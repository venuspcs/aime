// Tool-call repair for weak local models. Many small models (qwen2.5-coder:7b, llama3.2:3b...) emit a tool call as
// plain JSON text -- {"name":"edit","arguments":{...}} -- which Ollama doesn't convert to tool_calls, so the agent
// just "answers" with JSON and stops. AIME sits between dsh and the model: for requests that carry tools it asks the
// upstream non-streaming, repairs text tool calls into real tool_calls, and re-streams the result to dsh.
import { randomUUID } from 'node:crypto'
import { post } from './http.mjs'

export function extractJsonValues(text) {
  const out = []
  const s = String(text || '')
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '{') continue
    let depth = 0, inStr = false, esc = false
    for (let j = i; j < s.length; j++) {
      const c = s[j]
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
      if (c === '"') inStr = true
      else if (c === '{') depth++
      else if (c === '}') {
        depth--
        if (depth === 0) {
          try { out.push(JSON.parse(s.slice(i, j + 1))) } catch { /* not a tool call */ }
          i = j
          break
        }
      }
    }
  }
  return out
}

function candidates(text) {
  const out = []; const t = text.trim()
  const fenced = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map(m => m[1])
  const tagged = [...t.matchAll(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g)].map(m => m[1])
  for (const c of [...tagged, ...fenced, t]) {
    try { const j = JSON.parse(c.trim()); out.push(...(Array.isArray(j) ? j : [j])); if (out.length) break } catch { /* try next */ }
  }
  if (!out.length) out.push(...extractJsonValues(t))
  return out
}

const DANGEROUS = new Set(['bash', 'write', 'shell', 'exec'])

// Unknown permission values are dropped so the job's own mode is used.
// read-only is the only value kept, because it cannot widen the job.
export function normalizeToolArguments(raw) {
  let obj = raw
  const encoded = typeof raw === 'string'
  if (encoded) {
    try { obj = JSON.parse(raw) } catch { return raw }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return raw
  if (!('sandbox_permissions' in obj) && !('justification' in obj)) return raw
  const next = { ...obj }
  if (next.sandbox_permissions !== 'read-only') delete next.sandbox_permissions
  // dsh rejects justification unless a sandbox_permissions value is kept with it.
  if ('justification' in next && next.sandbox_permissions !== 'read-only') delete next.justification
  return encoded ? JSON.stringify(next) : next
}

// 2.0.1: small models call bash without the required "description"; fill it from the command.
export function fillToolDescription(name, raw) {
  if (!/^(bash|shell|pwsh)$/.test(name || '')) return raw
  let obj = raw
  const encoded = typeof raw === 'string'
  if (encoded) { try { obj = JSON.parse(raw) } catch { return raw } }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || typeof obj.command !== 'string') return raw
  if (typeof obj.description === 'string' && obj.description.trim()) return raw
  const next = { ...obj, description: ('Run: ' + obj.command.replace(/\s+/g, ' ').trim()).slice(0, 80) }
  return encoded ? JSON.stringify(next) : next
}

// 2.0.2: a write outside the project folder, or with a {placeholder} in its path, goes to the project folder instead.
const PH = /\{[A-Za-z_][\w-]*\}/
const WRITE_TOOLS = /^(write|edit|multiedit|str_replace_editor|create_file|apply_patch)$/i
export function fixWritePath(name, raw, projectDir) {
  if (!projectDir || !WRITE_TOOLS.test(name || '')) return raw
  let obj = raw
  const encoded = typeof raw === 'string'
  if (encoded) { try { obj = JSON.parse(raw) } catch { return raw } }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return raw
  const key = typeof obj.file_path === 'string' ? 'file_path' : typeof obj.path === 'string' ? 'path' : ''
  if (!key) return raw
  const p = obj[key]
  const root = String(projectDir).replace(/\/+$/, '')
  const abs = p.startsWith('/') || p.startsWith('~')
  const inside = abs ? (p === root || p.startsWith(root + '/')) : !p.split('/').includes('..')
  if (inside && !PH.test(p)) return raw
  const segs = p.split('/').filter(Boolean)
  const lastPh = segs.map(s => PH.test(s)).lastIndexOf(true)
  const rest = (lastPh >= 0 ? segs.slice(lastPh + 1) : (abs && p.startsWith(root + '/') ? segs.slice(root.split('/').filter(Boolean).length) : segs.slice(-1))).filter(s => s !== '..' && s !== '~' && !PH.test(s))
  if (!rest.length) return raw
  const next = { ...obj, [key]: rest.join('/') }
  return encoded ? JSON.stringify(next) : next
}
const DENIED = /permission denied|not permitted|read-only file system|EACCES|EROFS|outside the (?:project|workspace)|no such file or directory[^\n]*\{/i
export function hintDeniedWrites(messages, projectDir) {
  if (!projectDir || !Array.isArray(messages)) return messages
  return messages.map(m => (m?.role === 'tool' && typeof m.content === 'string' && DENIED.test(m.content) && !m.content.includes('AIME: save files'))
    ? { ...m, content: m.content + `\nAIME: save files inside the project folder ${projectDir} using relative paths like app.py. Do not use paths outside it or {placeholder} names.` }
    : m)
}
// 2.0.2: lines a chat-only model must not write (it has no tools)
const FAKE_LINE = /^\s*(?:[-*•>]\s*)?(?:[✅✔▶️🔧📝💾🔄⬆️🧭]+\s*)?(?:\*\*)?(?:running:|ran\b|executing\b|executed\b|wrote\b|saved\b|created\b|updated\b|modified\b|revised\b|edited\b|files? (?:created|changed|revised|updated|modified|written)|task complete|job (?:id|[0-9a-f]{8})|exit code|tool (?:call|result))/iu
export function scrubFakeClaims(text) {
  const lines = String(text || '').split('\n')
  const kept = lines.filter(l => !FAKE_LINE.test(l))
  if (kept.length === lines.length) return { text: String(text || ''), removed: 0 }
  return { text: kept.join('\n').trim() + '\n\n_AIME removed lines that claimed tool runs or file changes. Chat mode cannot run tools or change files; send it as a job to change code._', removed: lines.length - kept.length }
}

export function normalizeMessagePermissions(message, projectDir) {
  if (!message?.tool_calls?.length) return message
  return {
    ...message,
    tool_calls: message.tool_calls.map(tc => {
      if (!tc?.function) return tc
      return { ...tc, function: { ...tc.function, arguments: fixWritePath(tc.function.name, fillToolDescription(tc.function.name, normalizeToolArguments(tc.function.arguments)), projectDir) } }
    }),
  }
}
function parseXmlToolCall(body) {
  // Qwen3-Coder native XML format: <function=read><parameter=path>file.txt</parameter></function>
  const fnMatch = body.match(/<function=([A-Za-z0-9_.-]+)>([\s\S]*?)<\/function>/i)
  if (!fnMatch) return null
  const name = fnMatch[1].trim()
  const inner = fnMatch[2]
  const args = {}
  for (const pm of inner.matchAll(/<parameter=([A-Za-z0-9_.-]+)>([\s\S]*?)<\/parameter>/gi)) {
    const k = pm[1].trim()
    let v = pm[2]
    if (v.startsWith('\n')) v = v.slice(1)
    if (v.endsWith('\n')) v = v.slice(0, -1)
    try { args[k] = JSON.parse(v) } catch { args[k] = v }
  }
  return { name, arguments: args }
}

function parseTaggedToolCalls(text) {
  const calls = []
  for (const m of text.matchAll(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi)) {
    const inner = m[1].trim()
    if (!inner) continue
    let parsed = null
    try { parsed = JSON.parse(inner) } catch { /* try XML */ }
    if (parsed) {
      for (const item of (Array.isArray(parsed) ? parsed : [parsed])) {
        const name = item?.name ?? item?.function?.name ?? item?.tool
        const args = item?.arguments ?? item?.parameters ?? item?.function?.arguments ?? item?.args ?? {}
        if (name) calls.push({ name, arguments: args })
      }
      continue
    }
    const xml = parseXmlToolCall(inner)
    if (xml) calls.push(xml)
  }
  return calls
}

export function repairToolCalls(message, tools) {
  if (!tools?.length || message.tool_calls?.length || typeof message.content !== 'string' || !message.content.trim()) return message
  const names = new Set(tools.map(t => t.function?.name))
  let text = message.content.trim()
  let reasoning = message.reasoning
  // Strip Qwen3/DeepSeek <think>...</think> wrapper before checking for tool calls
  const thinkMatch = text.match(/^<think>([\s\S]*?)<\/think>\s*([\s\S]*)$/i)
  if (thinkMatch) {
    if (!reasoning && thinkMatch[1].trim()) reasoning = thinkMatch[1].trim()
    text = thinkMatch[2].trim()
  }
  // 1. Tagged <tool_call>...</tool_call> (JSON or Qwen3 XML <function=name><parameter=...>)
  if (/<tool_call>/i.test(text)) {
    const tagged = parseTaggedToolCalls(text).filter(c => c.name && !DANGEROUS.has(c.name) && names.has(c.name))
    if (tagged.length) {
      return {
        ...message,
        ...(reasoning ? { reasoning } : {}),
        content: '',
        tool_calls: tagged.map(c => ({
          id: 'call_' + randomUUID().slice(0, 8),
          type: 'function',
          function: { name: c.name, arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments ?? {}) },
        })),
      }
    }
    // Strip stray unclosed/trailing <tool_call> markers so they don't pollute plain replies
    const cleaned = text.replace(/<\/?tool_call>\s*$/gi, '').trim()
    if (cleaned !== message.content.trim()) {
      return { ...message, ...(reasoning ? { reasoning } : {}), content: cleaned }
    }
    return message
  }
  // 2. Bare JSON object tool call: {"name":"edit","arguments":{...}}
  if (text.includes('```') || !text.startsWith('{') || !text.endsWith('}')) return message
  let parsed
  try { parsed = JSON.parse(text) } catch { return message }
  const name = parsed.name ?? parsed.function?.name ?? parsed.tool
  const args = parsed.arguments ?? parsed.parameters ?? parsed.function?.arguments ?? parsed.args ?? {}
  if (!name || DANGEROUS.has(name)) return message
  if (!names.has(name)) return message
  return { ...message, ...(reasoning ? { reasoning } : {}), content: '', tool_calls: [{ id: 'call_' + randomUUID().slice(0, 8), type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }] }
}

export async function proxyWithRepair(ep, upstreamModel, body, res, opts = {}) {
  const wantStream = !!body.stream
  const sendUpstream = opts.transport || post
  const base = { id: 'aime-' + randomUUID().slice(0, 8), object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: upstreamModel }
  const sendChunk = (delta, fr = null, extra = {}) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta, finish_reason: fr }], ...extra })}\n\n`)
  }
  let hb = null
  if (wantStream) {
    // Flush SSE headers immediately so slow CPU models never trip the client's headersTimeout,
    // and send valid empty-delta OpenAI SSE heartbeats so bodyTimeout never trips either.
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' })
    res.flushHeaders?.()
    sendChunk({ role: 'assistant', content: '' })
    const hbMs = Number(opts.heartbeatMs ?? 15000)
    if (hbMs > 0) {
      hb = setInterval(() => {
        if (res.writableEnded || res.destroyed) { clearInterval(hb); return }
        sendChunk({})
      }, hbMs)
      hb.unref?.()
    }
  }
  const stopHb = () => { if (hb) { clearInterval(hb); hb = null } }
  opts.onActivity?.({ type: 'start' })
  let r
  try {
    r = await sendUpstream(ep.baseURL + '/chat/completions', ep.headers, { ...body, messages: hintDeniedWrites(body.messages, opts.projectDir), model: upstreamModel, stream: wantStream ? true : false, stream_options: undefined }, opts.signal)
  } catch (e) {
    stopHb()
    if (res.writableEnded) return
    if (wantStream || res.headersSent) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: { message: `model endpoint unreachable: ${e.message}` } })}\n\n`)
      return res.end()
    }
    res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: `model endpoint unreachable: ${e.message}` } }))
  }
  if (!r.ok) {
    stopHb()
    opts.onError?.(`HTTP ${r.status}`)
    const errText = await r.text()
    if (wantStream || res.headersSent) {
      let errObj
      try { errObj = JSON.parse(errText) } catch { errObj = { error: { message: errText || `HTTP ${r.status}` } } }
      if (!errObj.error) errObj = { error: errObj }
      res.write(`event: error\ndata: ${JSON.stringify(errObj)}\n\n`)
      return res.end()
    }
    res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(errText)
  }
  const ct = String(r.headers?.['content-type'] || r.headers?.get?.('content-type') || '').toLowerCase()
  let j
  if (wantStream && ct.includes('text/event-stream') && r.stream) {
    const dec = new TextDecoder()
    let sseBuf = '', accContent = '', accReasoning = '', accId = '', accModel = upstreamModel, accCreated = 0, accUsage = null, accFinish = 'stop'
    const tcMap = new Map()
    for await (const raw of r.stream) {
      sseBuf += typeof raw === 'string' ? raw : dec.decode(raw, { stream: true })
      let nl
      while ((nl = sseBuf.indexOf('\n')) >= 0) {
        const line = sseBuf.slice(0, nl).trim()
        sseBuf = sseBuf.slice(nl + 1)
        if (!line || line.startsWith(':') || !line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        let ev
        try { ev = JSON.parse(payload) } catch { continue }
        if (ev.id) accId = ev.id
        if (ev.model) accModel = ev.model
        if (ev.created) accCreated = ev.created
        if (ev.usage) accUsage = ev.usage
        const c0 = ev.choices?.[0]
        if (!c0) continue
        if (c0.finish_reason) accFinish = c0.finish_reason
        const delta = c0.delta || {}
        const rPart = delta.reasoning ?? delta.reasoning_content
        if (typeof rPart === 'string' && rPart.length) {
          accReasoning += rPart
          opts.onActivity?.({ type: 'thinking' })
        }
        if (typeof delta.content === 'string' && delta.content.length) {
          accContent += delta.content
          opts.onActivity?.({ type: 'token' })
        }
        if (Array.isArray(delta.tool_calls) && delta.tool_calls.length) {
          opts.onActivity?.({ type: 'token' })
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? tcMap.size
            const cur = tcMap.get(idx) || { id: tc.id || ('call_' + randomUUID().slice(0, 8)), type: tc.type || 'function', function: { name: '', arguments: '' } }
            if (tc.id) cur.id = tc.id
            if (tc.function?.name) cur.function.name += tc.function.name
            if (tc.function?.arguments) cur.function.arguments += tc.function.arguments
            tcMap.set(idx, cur)
          }
        }
      }
    }
    const toolCalls = [...tcMap.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
    j = {
      id: accId || base.id,
      created: accCreated || base.created,
      model: accModel || upstreamModel,
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: accContent,
          ...(accReasoning ? { reasoning: accReasoning } : {}),
          ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
        },
        finish_reason: accFinish,
      }],
      ...(accUsage ? { usage: accUsage } : {}),
    }
  } else {
    j = await r.json()
    opts.onActivity?.({ type: 'token' })
  }
  opts.onActivity?.({ type: 'done' })
  stopHb()
  const ch = j.choices?.[0]
  if (!ch) {
    if (wantStream || res.headersSent) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: { message: 'empty upstream completion' } })}\n\n`)
      return res.end()
    }
    res.writeHead(502); return res.end(JSON.stringify(j))
  }
  const msg = normalizeMessagePermissions(repairToolCalls(ch.message, body.tools), opts.projectDir); const repaired = msg !== ch.message
  const finish = msg.tool_calls?.length ? 'tool_calls' : (ch.finish_reason || 'stop')
  if (!wantStream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ...j, choices: [{ ...ch, message: msg, finish_reason: finish }], aime_repaired: repaired })) }
  if (j.id) base.id = j.id
  if (j.created) base.created = j.created
  if (j.model) base.model = j.model
  if (msg.reasoning) sendChunk({ reasoning: msg.reasoning, reasoning_content: msg.reasoning })
  if (msg.content) sendChunk({ content: msg.content })
  ;(msg.tool_calls || []).forEach((tc, index) => sendChunk({ tool_calls: [{ index, id: tc.id, type: 'function', function: tc.function }] }))
  sendChunk({}, finish)
  if (j.usage && !res.writableEnded) res.write(`data: ${JSON.stringify({ ...base, choices: [], usage: j.usage })}\n\n`)
  if (!res.writableEnded) res.end('data: [DONE]\n\n')
}
