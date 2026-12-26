// AIME 3.5.0 (private): Grok Build coding agent, run offline against AIME's own local models.
//
// Grok Build (https://github.com/xai-org/grok-build, Apache 2.0) runs headless inside AIME's agent
// sandbox: no network namespace of its own, only the loopback bridge to AIME's /llm route, the
// selected project folder writable, and a private GROK_HOME. No cloud API key is ever set.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { startUnixProxy, bridgeArgs } from './llmbridge.mjs'
import { inFlatpak, portalSandboxArgv, sandboxArgv, resolveBwrap, hiddenDirs, probeArgs, probeClosed, SANDBOX_REFUSAL, SANDBOX_LEAK } from './agentsandbox.mjs'
import { runtimeDir } from './apitoken.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const GROK_LICENSE = 'Apache-2.0'
export const DISALLOWED_TOOLS = ['web_search', 'web_fetch', 'Agent']

export function grokBinary() {
  const cands = [
    process.env.AIME_GROK_BUILD,
    '/app/bin/grok-build',
    path.join(HERE, '..', 'vendor-grok-build', 'bin', 'grok-build'),
    path.join(HERE, '..', 'bin', 'grok-build'),
  ].filter(Boolean)
  for (const p of cands) { try { fs.accessSync(p, fs.constants.X_OK); return p } catch { /* next */ } }
  return ''
}

export function grokVersion(bin = grokBinary()) {
  if (!bin) return ''
  const r = spawnSync(bin, ['--version'], { timeout: 15000, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: os.tmpdir(), GROK_HOME: path.join(os.tmpdir(), 'aime-grok-version') } })
  return String(r.stdout || r.stderr || '').trim().split('\n')[0] || ''
}

const tomlStr = s => JSON.stringify(String(s))

// Private config for one run. Only the local AIME endpoint is named, and telemetry/updates are off.
export function grokConfigToml({ baseUrl, modelId, token, contextWindow = 32768 }) {
  return [
    '# Written by AIME for one Grok Build run. Points only at AIME on 127.0.0.1.',
    '[models]',
    'default = "aime-local"',
    '',
    '[model.aime-local]',
    'model = ' + tomlStr(modelId),
    'name = "AIME local model"',
    'base_url = ' + tomlStr(baseUrl),
    'api_key = ' + tomlStr(token),
    'api_backend = "chat_completions"',
    'context_window = ' + Number(contextWindow || 32768),
    '',
    '[cli]',
    'auto_update = false',
    '',
    '[features]',
    'telemetry = false',
    'web_fetch = false',
    '',
    '[telemetry]',
    'trace_upload = false',
    'otel_enabled = false',
    '',
  ].join('\n')
}

export function grokArgs({ cwd, promptFile, maxTurns = 40 }) {
  return [
    '--prompt-file', promptFile,
    '--cwd', cwd,
    '-m', 'aime-local',
    '--output-format', 'streaming-json',
    '--yolo',
    '--no-auto-update',
    '--disallowed-tools', DISALLOWED_TOOLS.join(','),
    '--max-turns', String(maxTurns),
  ]
}

// Environment for the agent: nothing from the host except PATH and locale. No XAI key, no proxy.
export function grokEnv({ home, grokHome }) {
  const env = {
    PATH: (process.env.AIME_FLATPAK === '1' ? '/app/bin:' : '') + '/usr/local/bin:/usr/bin:/bin',
    HOME: home,
    GROK_HOME: grokHome,
    LANG: process.env.LANG || 'C.UTF-8',
    GROK_DISABLE_AUTOUPDATER: '1',
    GROK_TELEMETRY_ENABLED: '0',
    GROK_TELEMETRY_TRACE_UPLOAD: '0',
    NO_PROXY: '127.0.0.1,localhost',
  }
  // Inside the Flatpak the agent sandbox is the portal sandbox (flatpak-spawn --sandbox), which needs the
  // session bus address to ask the portal. Without it flatpak-spawn fails and the sandbox check refuses the run.
  if (process.env.AIME_FLATPAK === '1' && process.env.DBUS_SESSION_BUS_ADDRESS) env.DBUS_SESSION_BUS_ADDRESS = process.env.DBUS_SESSION_BUS_ADDRESS
  return env
}

const SKIP = new Set(['.aime', '.git', 'node_modules', '__pycache__', '.venv'])
export function snapshot(dir) {
  const seen = new Map(); let n = 0
  const walk = (d, depth) => {
    if (depth > 6 || n > 5000) return
    let list = []
    try { list = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of list) {
      if (SKIP.has(e.name)) continue
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p, depth + 1)
      else if (e.isFile()) {
        try {
          const st = fs.statSync(p)
          let text = null, sig = st.mtimeMs + ':' + st.size
          if (st.size <= 256 * 1024) {
            const b = fs.readFileSync(p)
            sig = crypto.createHash('sha1').update(b).digest('hex')   // content hash: catches same-size edits within one mtime tick
            if (!b.includes(0)) text = b.toString('utf8')
          }
          seen.set(path.relative(dir, p), { sig, text })
          n++
        } catch { /* gone */ }
      }
    }
  }
  walk(dir, 0)
  return seen
}

// Small unified-style diff (line based). Good enough to show what the agent changed.
export function lineDiff(before, after, name) {
  const a = before == null ? [] : String(before).split('\n')
  const b = after == null ? [] : String(after).split('\n')
  const out = ['--- ' + (before == null ? '/dev/null' : 'a/' + name), '+++ ' + (after == null ? '/dev/null' : 'b/' + name)]
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  let ja = a.length, jb = b.length
  while (ja > i && jb > i && a[ja - 1] === b[jb - 1]) { ja--; jb-- }
  const ctxStart = Math.max(0, i - 2)
  for (let k = ctxStart; k < i; k++) out.push(' ' + a[k])
  for (let k = i; k < ja; k++) out.push('-' + a[k])
  for (let k = i; k < jb; k++) out.push('+' + b[k])
  for (let k = ja; k < Math.min(a.length, ja + 2); k++) out.push(' ' + a[k])
  return out.slice(0, 400).join('\n')
}

export function changesSince(dir, before) {
  const now = snapshot(dir)
  const changes = []
  for (const [rel, cur] of now) {
    const old = before.get(rel)
    if (!old) changes.push({ file: rel, kind: 'created', diff: lineDiff(null, cur.text ?? '', rel) })
    else if (old.sig !== cur.sig) changes.push({ file: rel, kind: 'edited', diff: lineDiff(old.text ?? '', cur.text ?? '', rel) })
  }
  for (const rel of before.keys()) if (!now.has(rel)) changes.push({ file: rel, kind: 'deleted', diff: lineDiff(before.get(rel).text ?? '', null, rel) })
  return changes
}

function mkdirPrivate(d) { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d }

function capture(argv, env, cwd) {
  return new Promise(resolve => {
    const p = spawn(argv[0], argv.slice(1), { cwd, env })
    let out = ''
    p.stdout.on('data', d => { out += d })
    p.stderr.on('data', d => { out += d })
    p.on('error', e => resolve(out + String(e.message)))
    p.on('close', () => resolve(out))
  })
}

export class GrokBuildRuns {
  constructor({ dataDir, port, token, projectsRoot, resolveProject, agentModelId }) {
    this.dataDir = dataDir
    this.port = port
    this.token = token
    this.projectsRoot = projectsRoot
    this.resolveProject = resolveProject
    this.agentModelId = agentModelId
    this.runs = new Map()
  }

  info() {
    const bin = grokBinary()
    return { available: !!bin, binary: bin, version: bin ? grokVersion(bin) : '', license: GROK_LICENSE, source: 'https://github.com/xai-org/grok-build', offline: true }
  }

  list() {
    return [...this.runs.values()].map(r => this.summary(r)).reverse()
  }

  summary(r) {
    return { id: r.id, project: r.project, model: r.model, task: r.task, status: r.status, started: r.started, ended: r.ended || null, code: r.code ?? null, changes: r.changes || [], error: r.error || '' }
  }

  get(id, since = 0) {
    const r = this.runs.get(id)
    if (!r) return null
    return { ...this.summary(r), events: r.events.slice(Math.max(0, since)), next: r.events.length, final: r.final || '' }
  }

  emit(r, ev) {
    r.events.push({ t: Date.now(), ...ev })
    if (r.events.length > 5000) r.events.splice(0, r.events.length - 5000)
  }

  async start({ project, task, model }) {
    if (process.platform === 'win32') throw new Error('Grok Build in AIME needs the Linux sandbox.')
    const name = String(project || '')
    const dir = this.resolveProject(name)
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('Pick a project folder first.')
    const text = String(task || '').trim()
    if (!text) throw new Error('Write what the coding agent should do.')
    if (text.length > 20000) throw new Error('That task is too long.')
    const bin = grokBinary()
    if (!bin) throw new Error('The Grok Build agent is not installed in this AIME build.')
    if ([...this.runs.values()].some(r => r.status === 'running')) throw new Error('A Grok Build run is already going. Stop it first, or wait for it to finish.')
    const provider = String(model?.provider || 'ollama')
    let modelId = String(model?.model || '')
    if (!modelId) throw new Error('Pick a local model first.')
    if (provider.startsWith('peer:')) throw new Error('Grok Build runs on this computer\'s own local models only.')
    if (this.agentModelId) { try { modelId = await this.agentModelId({ provider, model: modelId }) } catch { /* installed tag */ } }

    const id = 'gb-' + crypto.randomBytes(4).toString('hex')
    const r = { id, project: name, dir, model: provider + '/' + modelId, task: text, status: 'running', started: Date.now(), events: [], proc: null, changes: [], before: snapshot(dir) }
    this.runs.set(id, r)
    this.emit(r, { type: 'info', text: 'Starting Grok Build with ' + r.model + ' in ' + dir })
    this.launch(r, bin, provider, modelId).catch(e => { r.status = 'failed'; r.error = String(e.message || e); r.ended = Date.now(); this.emit(r, { type: 'error', text: r.error }) })
    return this.summary(r)
  }

  async launch(r, bin, provider, modelId) {
    const base = mkdirPrivate(path.join(this.dataDir, 'grok-build'))
    const home = mkdirPrivate(path.join(base, 'home-' + r.id))
    const grokHome = mkdirPrivate(path.join(home, '.grok'))
    const seg = s => encodeURIComponent(String(s)).replace(/%3A/gi, ':')
    const baseUrl = 'http://127.0.0.1:' + this.port + '/llm/' + seg(r.project) + '/' + seg(provider) + '/v1'
    fs.writeFileSync(path.join(grokHome, 'config.toml'), grokConfigToml({ baseUrl, modelId, token: this.token() }), { mode: 0o600 })
    const promptFile = path.join(home, 'task.txt')
    fs.writeFileSync(promptFile, r.task + '\n\nWork only inside the current project folder. Use your file tools to make the change, then briefly say what you changed.\n', { mode: 0o600 })
    const env = grokEnv({ home, grokHome })

    const flatpak = inFlatpak()
    const sockDir = flatpak ? mkdirPrivate(path.join(r.dir, '.aime')) : mkdirPrivate(path.join(runtimeDir(), 'grok-' + crypto.randomBytes(8).toString('hex')))
    const sock = path.join(sockDir, 'grok-llm-' + r.id + '.sock')
    const bwrap = flatpak ? '' : resolveBwrap()
    if (!flatpak && !bwrap) throw new Error(SANDBOX_REFUSAL)
    let proxy = null
    try { proxy = startUnixProxy(sock, this.port) } catch { proxy = null }
    if (!proxy) throw new Error('AIME cannot open the local model bridge for Grok Build.')
    r.proxy = proxy
    const cleanup = () => {
      try { proxy.close() } catch { /* closed */ }
      try { fs.rmSync(sock, { force: true }) } catch { /* gone */ }
      if (!flatpak) { try { fs.rmSync(sockDir, { recursive: true, force: true }) } catch { /* gone */ } }
    }
    const args = grokArgs({ cwd: r.dir, promptFile })
    const job = [process.execPath, ...bridgeArgs(sock, this.port), bin, ...args]
    const wrap = (c, a) => flatpak
      ? portalSandboxArgv(c, a, { projectDir: r.dir, socketPath: sock, homeDir: home, home, grokHome })
      : sandboxArgv(c, a, { runtimeDir: process.env.XDG_RUNTIME_DIR, hide: hiddenDirs(), projectDir: r.dir, binds: [home, sockDir], bwrap })
    const [pc, ...pa] = probeArgs()
    let probe = await capture(wrap(pc, pa), env, r.dir)
    if (!probeClosed(probe)) probe = await capture(wrap(pc, pa), env, r.dir)
    if (!probeClosed(probe)) { cleanup(); throw new Error(SANDBOX_LEAK) }
    this.emit(r, { type: 'info', text: 'Sandbox checked: no network and no host access. The model is reached only through AIME on 127.0.0.1.' })
    if (r.cancelRequested) { cleanup(); r.status = 'cancelled'; r.ended = Date.now(); this.emit(r, { type: 'status', text: 'Stopped.' }); return }
    const wrapped = wrap(job[0], job.slice(1))
    const p = spawn(wrapped[0], wrapped.slice(1), { cwd: r.dir, env, stdio: ['ignore', 'pipe', 'pipe'] })
    r.proc = p
    let buf = ''
    p.stdout.on('data', d => {
      buf += d
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1)
        if (line.trim()) this.onLine(r, line)
      }
    })
    p.stderr.on('data', d => {
      const t = String(d).split(this.token()).join('[token]')
      for (const line of t.split('\n')) if (line.trim()) this.emit(r, { type: 'stderr', text: line.slice(0, 2000) })
    })
    p.on('error', e => { this.emit(r, { type: 'error', text: 'Grok Build failed to start: ' + e.message }) })
    p.on('close', code => {
      if (buf.trim()) this.onLine(r, buf)
      cleanup()
      r.code = code
      r.ended = Date.now()
      try { r.changes = changesSince(r.dir, r.before) } catch { r.changes = [] }
      if (r.cancelRequested) r.status = 'cancelled'
      else if (r.errorSeen && !r.changes.length) r.status = 'failed'
      else r.status = code === 0 ? 'done' : 'failed'
      for (const c of r.changes) this.emit(r, { type: 'diff', file: c.file, kind: c.kind, text: c.diff })
      this.emit(r, { type: 'status', text: r.status === 'done' ? 'Finished.' : r.status === 'cancelled' ? 'Stopped.' : 'Stopped with an error (exit ' + code + ').' })
      try { fs.rmSync(home, { recursive: true, force: true }) } catch { /* keep */ }
    })
  }

  onLine(r, line) {
    let ev
    try { ev = JSON.parse(line) } catch { return this.emit(r, { type: 'text', text: line.slice(0, 4000) }) }
    const type = String(ev.type || '')
    if (type === 'thought') return this.emit(r, { type: 'thought', text: String(ev.data || '') })
    if (type === 'text') { r.final = (r.final || '') + String(ev.data || ''); return this.emit(r, { type: 'text', text: String(ev.data || '') }) }
    if (type === 'tool_call') return this.emit(r, { type: 'tool_call', tool: ev.toolName || ev.title || '', title: ev.title || '', input: ev.rawInput ?? null, id: ev.toolCallId })
    if (type === 'tool_call_update') return this.emit(r, { type: 'tool_result', id: ev.toolCallId, status: ev.status || '', output: ev.rawOutput ?? ev.content ?? null })
    if (type === 'error') { r.errorSeen = true; r.error = String(ev.message || 'error'); return this.emit(r, { type: 'error', text: r.error }) }
    if (type === 'end') return this.emit(r, { type: 'end', text: 'Agent finished (' + (ev.stopReason || 'end') + ', ' + (ev.num_turns ?? '?') + ' turns).' })
    if (type === 'usage' || type === 'available_commands') return   // protocol only, never shown in Output
    this.emit(r, { type: type || 'event', text: JSON.stringify(ev).slice(0, 2000) })
  }

  cancel(id) {
    const r = this.runs.get(id)
    if (!r) return null
    if (r.status !== 'running') return this.summary(r)
    r.cancelRequested = true
    const p = r.proc
    if (p && p.pid) {
      try { spawnSync('pkill', ['-TERM', '-P', String(p.pid)], { timeout: 3000 }) } catch { /* no pkill */ }
      try { p.kill('SIGTERM') } catch { /* gone */ }
      const k = setTimeout(() => { try { p.kill('SIGKILL') } catch { /* gone */ } }, 3000)
      k.unref?.()
    }
    this.emit(r, { type: 'status', text: 'Stopping…' })
    return this.summary(r)
  }
}
