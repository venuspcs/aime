// Preloaded into dsh child processes so slow local Ollama prompt prefill / reasoning
// does not trip Node/undici's built-in 300 s headersTimeout or bodyTimeout, and so
// proxy SSE keepalive comment lines (": keepalive", ": stream open") never abort streaming.
//
// IMPORTANT: Never assign the app tree's undici Agent onto Node's built-in
// Symbol.for('undici.globalDispatcher.1') -- Node's built-in undici can be a different
// major version, which causes UND_ERR_INVALID_ARG ("invalid onRequestStart method").
// Instead, pair undici.fetch and undici.Agent from the same undici package.

export function stripSseCommentsStream() {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buf = ''
  let eventLines = []
  let hasData = false
  const flushEvent = () => {
    if (!eventLines.length) return ''
    const out = hasData ? eventLines.join('\n') + '\n\n' : ''
    eventLines = []
    hasData = false
    return out
  }
  return new TransformStream({
    transform(chunk, controller) {
      buf += decoder.decode(chunk, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      let out = ''
      for (const rawLine of lines) {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
        if (line.startsWith(':')) continue
        if (line === '') {
          out += flushEvent()
          continue
        }
        if (line.startsWith('data:')) hasData = true
        eventLines.push(line)
      }
      if (out) controller.enqueue(encoder.encode(out))
    },
    flush(controller) {
      buf += decoder.decode()
      if (buf) {
        const line = buf.endsWith('\r') ? buf.slice(0, -1) : buf
        if (line && !line.startsWith(':')) {
          if (line.startsWith('data:')) hasData = true
          eventLines.push(line)
        }
      }
      const out = flushEvent()
      if (out) controller.enqueue(encoder.encode(out))
    },
  })
}
export function wrapSseResponse(res) {
  if (!res || !res.body) return res
  const ct = String(res.headers?.get?.('content-type') || '').toLowerCase()
  if (!ct.includes('text/event-stream')) return res
  try {
    const filtered = res.body.pipeThrough(stripSseCommentsStream())
    return new Response(filtered, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    })
  } catch {
    return res
  }
}

try {
  const undici = await import('undici')
  const rawTimeout = process.env.AIME_UNDICI_TIMEOUT_MS
  const parsed = rawTimeout === undefined || rawTimeout === '' ? 0 : Number(rawTimeout)
  const timeoutMs = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
  const agent = new undici.Agent({
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs,
    connectTimeout: timeoutMs > 0 ? Math.min(timeoutMs, 30000) : 30000,
  })
  undici.setGlobalDispatcher(agent)
  if (typeof undici.fetch === 'function') {
    globalThis.fetch = async function aimePreloadFetch(input, init) {
      const nextInit = init ? { ...init } : {}
      if (!nextInit.dispatcher) nextInit.dispatcher = agent
      const res = await undici.fetch(input, nextInit)
      return wrapSseResponse(res)
    }
  }
} catch {
  // undici not resolvable in this environment; wrap built-in fetch for SSE comment stripping only
  const baseFetch = globalThis.fetch
  if (typeof baseFetch === 'function') {
    globalThis.fetch = async function aimeSseFetch(input, init) {
      const res = await baseFetch(input, init)
      return wrapSseResponse(res)
    }
  }
}
