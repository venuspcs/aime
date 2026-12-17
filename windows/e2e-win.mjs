// AIME 3.1.0 for Windows: end-to-end test on a real Windows machine (run with the installed node.exe).
//   node e2e-win.mjs <install app dir>
// Needs AIME running (start it from the Desktop shortcut). Signs in with the per-user bearer token, as the desktop app does.
// Creates and deletes one throwaway Private Shared Memory account and removes its test fact from the local notes.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process'
const APP = process.argv[2] || path.join(process.env.LOCALAPPDATA, 'AIME', 'app')
const { windowsPipeName, windowsRuntimeDir, pipeKey, pipeProof } = await import('file:///' + path.join(APP, 'src', 'apitoken.mjs').replace(/\\/g, '/'))
const PIPE = windowsPipeName({ dir: windowsRuntimeDir() })
let pass = 0, fail = 0
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m) }
function req({ pipe = false, method = 'GET', p, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body))
    const h = { host: '127.0.0.1:8765', ...headers }
    if (data) { h['content-type'] = 'application/json'; h['content-length'] = data.length } else if (method === 'POST') h['content-length'] = 0
    const o = pipe ? { socketPath: PIPE, method, path: p, headers: h } : { host: '127.0.0.1', port: 8765, method, path: p, headers: h }
    const r = http.request({ ...o, timeout: 60000 }, res => { let b = ''; res.setEncoding('utf8'); res.on('data', d => b += d); res.on('end', () => { let j = null; try { j = JSON.parse(b) } catch {} resolve({ s: res.statusCode, h: res.headers, j, b }) }) })
    r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', reject); if (data) r.write(data); r.end()
  })
}
const N = () => crypto.randomBytes(32).toString('hex')
// ---- private pipe
const n0 = N()
const ping = await req({ pipe: true, p: '/api/win/ping?nonce=' + n0 })
ok(ping.j && ping.j.proof === pipeProof(pipeKey(windowsRuntimeDir()), 'ping', n0, ping.j.port), 'pipe server proves it holds this user\'s pipe key (HMAC challenge)')
ok((await req({ pipe: true, p: '/api/win/ping' })).s === 400, 'pipe ping without a nonce is refused')
ok(ping.s === 200 && ping.j.ok && ping.j.version === '3.1.0', 'pipe: /api/win/ping 200 over ' + PIPE.replace(/[0-9a-f]{32}$/, '<hmac>'))
ok(/^\\\\\.\\pipe\\aime-api-[a-z0-9-]+-[0-9a-f]{32}$/.test(PIPE), 'pipe name is per-user with an HMAC suffix')
// ---- unauthenticated TCP
for (const p of ['/api/status', '/api/privmem', '/api/peer/team-info', '/api/peer/info', '/api/models', '/api/projects', '/api/jobs', '/api/paths', '/api/deps'])
  ok((await req({ p })).s === 401, 'unauthenticated GET ' + p + ' -> 401')
ok((await req({ method: 'POST', p: '/api/privmem', body: { enabled: true } })).s === 401, 'unauthenticated POST /api/privmem -> 401')
ok((await req({ method: 'POST', p: '/api/win/shutdown?nonce=' + N() })).s === 404, 'TCP cannot stop AIME (/api/win/shutdown -> 404)')
ok((await req({ p: '/api/win/ping' })).s === 404, 'TCP cannot reach the pipe-only ping')
ok((await req({ method: 'POST', p: '/llm/x/ollama/v1/chat/completions', body: { model: 'x', messages: [] } })).s === 401, 'the agent LLM proxy (/llm/) refuses callers without the session token')
// ---- bearer token (the desktop app reads runtime\\api-token; the folder is this user's only)
const TOKEN = fs.readFileSync(path.join(windowsRuntimeDir(), 'api-token'), 'utf8').trim()
ok(/^[A-Za-z0-9_-]{32,}$/.test(TOKEN), 'session token present in the per-user runtime folder')
ok((await req({ p: '/api/status', headers: { authorization: 'Bearer ' + 'x'.repeat(TOKEN.length) } })).s === 401, 'wrong bearer token -> 401')
ok((await req({ p: '/api/status', headers: { authorization: 'Basic ' + TOKEN } })).s === 401, 'token in the wrong scheme -> 401')
ok((await req({ p: '/api/status', headers: { cookie: 'aime_session=' + 'b'.repeat(64), 'sec-fetch-site': 'same-origin' } })).s === 401, 'forged session cookie -> 401')
ok((await req({ method: 'POST', p: '/api/win/bootstrap?nonce=' + N() })).s === 404, 'TCP has no sign-in minting endpoint')
const A = { authorization: 'Bearer ' + TOKEN }
// ---- authenticated
const st = await req({ p: '/api/status', headers: A })
ok(st.s === 200 && st.j.self && st.j.self.name, 'authenticated /api/status -> 200 (' + (st.j && st.j.self && st.j.self.name) + ')')
const pm0 = await req({ p: '/api/privmem', headers: A })
ok(pm0.s === 200 && pm0.j.enabled === false && pm0.j.localOnly === true && pm0.j.signedIn === false, 'authenticated /api/privmem -> 200; Private Shared Memory is OFF by default')
ok(pm0.j.url === 'https://aime-private-memory.venuspcs.workers.dev', 'Private Shared Memory points at the AIME Worker')
for (const p of ['/api/peer/info', '/api/models', '/api/projects', '/api/jobs', '/api/paths', '/api/deps', '/api/hardware/live']) {
  const r = await req({ p, headers: A }); ok(r.s === 200 && r.j !== null, 'authenticated GET ' + p + ' -> 200')
}
const ti = await req({ p: '/api/peer/team-info', headers: A })
ok(ti.s === 404, 'authenticated local /api/peer/team-info -> 404 (peer-only endpoint for paired machines, same as Linux)')
const deps = (await req({ p: '/api/deps', headers: A })).j
ok(deps.status.platform === 'windows' && deps.plan.every(s => s.dep === 'ollama'), 'deps: platform windows; install plan only offers Ollama (winget)')
// ---- Windows path safety
for (const n of ['..\\..\\evil', 'C:\\Windows\\Temp\\x', '\\\\127.0.0.1\\c$\\x', 'CON', 'nul.txt', 'a:stream', 'trail.', 'COM1'])
  ok((await req({ method: 'POST', p: '/api/projects', headers: A, body: { name: n } })).s >= 400, 'project name refused: ' + JSON.stringify(n))
const pn = 'win-e2e-' + crypto.randomBytes(3).toString('hex')
const mk = await req({ method: 'POST', p: '/api/projects', headers: A, body: { name: pn } })
const pdir = mk.j && mk.j.dir
ok(mk.s === 200 && pdir && path.isAbsolute(pdir) && path.basename(pdir) === pn && fs.existsSync(pdir), 'normal project created in the AIME storage folder (' + pdir + ')')
// ---- Private Shared Memory against the live Worker (throwaway account, deleted at the end)
const user = 'winmini-' + crypto.randomBytes(4).toString('hex')
const PASS = 'Win E2E ' + crypto.randomBytes(12).toString('base64') + ' 7!'
const canary = 'CANARY' + crypto.randomBytes(5).toString('hex').toUpperCase()
const on = await req({ method: 'POST', p: '/api/privmem', headers: A, body: { enabled: true } })
ok(on.s === 200 && on.j.enabled === true, 'turned Private Shared Memory on')
const reg = await req({ method: 'POST', p: '/api/privmem/register', headers: A, body: { username: user, passphrase: PASS, remember: false } })
ok(reg.s === 200 && /^([A-Z2-7]{5}-){10}[A-Z2-7]{5}$/.test(reg.j.recoveryKey || ''), 'registered a throwaway account on the live Worker from Windows')
const rem = await req({ method: 'POST', p: '/api/privmem/remember', headers: A, body: { text: 'remember that my test canary is ' + canary } })
ok(rem.s === 200 && rem.j.saved === 'synced', 'a fact was encrypted on Windows and synced (' + (rem.j && rem.j.saved) + ')')
const sy = await req({ method: 'POST', p: '/api/privmem/sync', headers: A, body: {} })
ok(sy.s === 200 && sy.j.status.signedIn && !sy.j.status.lastError, 'sync OK, no error')
const items = await req({ method: 'POST', p: '/api/privmem/items', headers: A, body: {} })
ok(items.s === 200 && JSON.stringify(items.j).includes(canary), 'the fact decrypts back on Windows')
const del = await req({ method: 'POST', p: '/api/privmem/delete-account', headers: A, body: { passphrase: PASS } })
ok(del.s === 200, 'deleted the throwaway account (and its D1 rows) ' + del.s)
const relog = await req({ method: 'POST', p: '/api/privmem/login', headers: A, body: { username: user, passphrase: PASS, remember: false } })
ok(relog.s >= 400 && /do not match/i.test(relog.b), 'the deleted account no longer exists on the Worker (login refused)')
const off = await req({ method: 'POST', p: '/api/privmem', headers: A, body: { enabled: false } })
ok(off.s === 200 && off.j.enabled === false && off.j.signedIn === false, 'Private Shared Memory back off and signed out')
// ---- the test fact is also saved to this computer's memory notes; take only that line back out
const mem = path.join(process.env.APPDATA, 'AIME', 'data', 'memory.md')
try { const t = fs.readFileSync(mem, 'utf8'); fs.writeFileSync(mem, t.split(/\r?\n/).filter(l => !/test canary is CANARY[0-9A-F]{10}\b/.test(l)).join('\n')) } catch {}
let memText = ''; try { memText = fs.readFileSync(mem, 'utf8') } catch {}
ok(!memText.includes(canary), 'test fact removed from the local memory notes')
try { fs.rmSync(pdir, { recursive: true, force: true }) } catch {}
ok(!fs.existsSync(pdir), 'test project removed')
console.log('E2E ' + pass + ' pass, ' + fail + ' fail')
process.exit(fail ? 1 : 0)
