#!/usr/bin/env node
// AIME 3.1.0 for Windows: the app launcher. AIME.exe starts it with no console window.
//  1. Reuse the running AIME server, or start one hidden (one at a time: a lock file plus the private pipe).
//     A pipe server is trusted only after it answers an HMAC challenge with this user's pipe key.
//  2. Open the AIME desktop app (PyQt6, the same app as on Linux) with the bundled pythonw.exe (no console).
//  3. When the last AIME window closes, ask the server to stop cleanly.
// For AIME.exe it prints exactly one line: "READY <address>" or "ERROR <message>".
//   node aime-launcher.mjs          open AIME
//   node aime-launcher.mjs --stop   stop a running AIME (the installer and uninstaller use this)
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { windowsRuntimeDir, windowsPipeName, pipeKey, pipeProof } from '../src/apitoken.mjs'

if (process.platform !== 'win32') { console.log('ERROR This launcher is for Windows. On Linux run: aime open'); process.exit(2) }
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RT = windowsRuntimeDir()
const LOCK = path.join(RT, 'launch.lock')
const LOG = path.join(RT, 'launcher.log')
const SERVER_LOG = path.join(RT, 'aime-server.log')
const GUI_LOG = path.join(RT, 'aime-gui.log')
const PYW = path.join(APP, 'python', 'pythonw.exe')
const GUI = path.join(APP, 'desktop', 'aime_gui.py')
const args = process.argv.slice(2)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const log = m => { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + m + '\n') } catch { /* best effort */ } }
let said = false
const say = line => { if (said) return; said = true; try { process.stdout.write(line + '\n') } catch { /* AIME.exe already gone */ } }
const nonce = () => crypto.randomBytes(32).toString('hex')
// Same tag as desktop/winplat.py user_tag(): the desktop app's single-instance pipe is \\.\pipe\aime-gui-<tag>.
const GUI_PIPE = 'aime-gui-' + crypto.createHash('sha256').update((process.env.USERDOMAIN || '') + '\\' + (process.env.USERNAME || '') + '|' + (process.env.LOCALAPPDATA || '')).digest('hex').slice(0, 16)
const guiOpen = () => { try { return fs.readdirSync('\\\\.\\pipe\\').some(n => n.toLowerCase() === GUI_PIPE) } catch { return false } }

function pipeReq(method, p, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: windowsPipeName({ dir: RT }), method, path: p, headers: { host: 'localhost', 'content-length': 0 }, timeout: timeoutMs }, res => {
      let b = ''
      res.setEncoding('utf8')
      res.on('data', d => { b += d; if (b.length > 65536) req.destroy(new Error('reply too large')) })
      res.on('end', () => { let j = null; try { j = JSON.parse(b) } catch { /* not JSON */ } resolve({ status: res.statusCode, json: j }) })
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end()
  })
}
const ping = async () => {
  try {
    const n = nonce(); const r = await pipeReq('GET', '/api/win/ping?nonce=' + n, 2000)
    if (r.status !== 200 || !r.json || !r.json.ok) return null
    if (r.json.proof !== pipeProof(pipeKey(RT), 'ping', n, r.json.port)) { log('a pipe answered without the right proof; ignored'); return null }
    return r.json
  } catch { return null }
}

function takeLock() {
  try { const fd = fs.openSync(LOCK, 'wx'); fs.writeSync(fd, String(process.pid)); fs.closeSync(fd); return true } catch (e) {
    if (e.code !== 'EEXIST') throw e
    try { if (Date.now() - fs.statSync(LOCK).mtimeMs > 120000) { fs.rmSync(LOCK, { force: true }); return takeLock() } } catch { /* raced */ }
    return false
  }
}
const rotate = f => { try { if (fs.statSync(f).size > 5e6) fs.renameSync(f, f + '.old') } catch { /* no log yet */ } }

async function ensureServer() {
  let info = await ping()
  if (info) return info
  const mine = takeLock()
  let exited = null
  try {
    if (mine) {
      info = await ping()
      if (info) return info
      rotate(SERVER_LOG)
      const out = fs.openSync(SERVER_LOG, 'a')
      const child = spawn(process.execPath, [path.join(APP, 'src', 'server.mjs')], {
        cwd: APP, detached: true, windowsHide: true, stdio: ['ignore', out, out],
        env: { ...process.env, AIME_WINDOWS_APP: '1', NoDefaultCurrentDirectoryInExePath: '1' },
      })
      child.on('exit', code => { exited = code })
      child.unref()
      fs.closeSync(out)
      log('started the AIME server, pid ' + child.pid)
    }
    for (let i = 0; i < 180; i++) {
      info = await ping()
      if (info) return info
      if (mine && exited !== null) { log('the AIME server exited with code ' + exited); break }
      await sleep(500)
    }
    return null
  } finally { if (mine) fs.rmSync(LOCK, { force: true }) }
}

async function stopServer() {
  if (!(await ping())) return false
  try { await pipeReq('POST', '/api/win/shutdown?nonce=' + nonce()) } catch { /* it may close the pipe as it stops */ }
  for (let i = 0; i < 40 && (await ping()); i++) await sleep(250)
  return true
}

async function main() {
  if (args[0] === '--stop') { console.log((await stopServer()) ? 'AIME stopped' : 'AIME was not running'); return 0 }
  if (!fs.existsSync(PYW) || !fs.existsSync(GUI)) { say('ERROR AIME is not installed completely (the desktop app is missing). Reinstall AIME.'); return 1 }
  const info = await ensureServer()
  if (!info) { say('ERROR AIME could not start. Details are in ' + SERVER_LOG); return 1 }
  const port = Number(info.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('bad port from the AIME server')
  const base = 'http://127.0.0.1:' + port
  // A window is already open: the new desktop app only asks it to come to the front and exits; this launcher
  // must not become a second watcher of the same window.
  const already = guiOpen()
  rotate(GUI_LOG)
  const out = fs.openSync(GUI_LOG, 'a')
  const gui = spawn(PYW, ['-X', 'utf8', GUI], {
    cwd: path.dirname(GUI), detached: true, stdio: ['ignore', out, out],
    env: { ...process.env, AIME_URL: base, AIME_PORT: String(port), PYTHONDONTWRITEBYTECODE: '1', PYTHONNOUSERSITE: '1', NoDefaultCurrentDirectoryInExePath: '1' },
  })
  let guiExit = null
  gui.on('exit', code => { guiExit = code })
  gui.unref()
  fs.closeSync(out)
  if (already) {
    for (let i = 0; i < 60 && guiExit === null; i++) await sleep(500)
    say('READY ' + base); log('AIME was already open; brought its window to the front')
    return 0
  }
  let open = false
  for (let i = 0; i < 120 && !open; i++) {
    await sleep(500)
    open = guiOpen()
    if (!open && guiExit !== null) break
  }
  if (!open) {
    if (guiExit === 0) { say('READY ' + base); return 0 }   // a second launch: the open window was brought to the front
    say('ERROR The AIME window could not open. Details are in ' + GUI_LOG); log('the desktop app exited with code ' + guiExit); return 1
  }
  say('READY ' + base)
  log('AIME window open, server at ' + base)
  for (;;) {
    while (guiOpen()) await sleep(2000)
    await sleep(2000)
    if (guiOpen() || fs.existsSync(LOCK)) continue
    if (await stopServer()) log('the AIME window closed; the server stopped')
    return 0
  }
}

main().then(code => process.exit(code), e => { log('error ' + (e && e.stack || e)); say('ERROR ' + (e && e.message || e)); process.exit(1) })
