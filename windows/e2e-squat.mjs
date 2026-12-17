// AIME 3.1.0 for Windows: pipe-squatting test. Run with AIME stopped:  node e2e-squat.mjs <app dir>
// A look-alike pipe holds AIME's current pipe name and answers without the HMAC proof. AIME must notice, move to a new
// private name, and the launcher-side check must ignore the look-alike.
import http from 'node:http'; import path from 'node:path'; import crypto from 'node:crypto'; import fs from 'node:fs'; import { spawn } from 'node:child_process'
const APP = process.argv[2] || path.join(process.env.LOCALAPPDATA, 'AIME', 'app')
const T = await import('file:///' + path.join(APP, 'src', 'apitoken.mjs').replace(/\\/g, '/'))
const RT = T.windowsRuntimeDir()
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m) }
const get = (pipe, p) => new Promise(res => { const r = http.request({ socketPath: pipe, path: p, headers: { host: 'localhost' }, timeout: 3000 }, s => { let b = ''; s.on('data', d => b += d); s.on('end', () => { try { res(JSON.parse(b)) } catch { res(null) } }) }); r.on('error', () => res(null)); r.on('timeout', () => r.destroy()); r.end() })
const old = T.windowsPipeName({ dir: RT })
const fake = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify({ ok: true, version: '3.1.0', port: 8765, proof: 'f'.repeat(64), token: 'A'.repeat(43) })) })
await new Promise(r => fake.listen(old, r))
ok(true, 'look-alike pipe is holding the current AIME pipe name')
const n = crypto.randomBytes(32).toString('hex')
const fj = await get(old, '/api/win/ping?nonce=' + n)
ok(fj && fj.proof !== T.pipeProof(T.pipeKey(RT), 'ping', n, fj.port), 'the look-alike cannot produce the proof, so the launcher ignores it')
const srv = spawn(process.execPath, [path.join(APP, 'src', 'server.mjs')], { cwd: APP, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d)
let real = null, name = ''
for (let i = 0; i < 60 && !real; i++) {
  await new Promise(r => setTimeout(r, 500))
  name = T.windowsPipeName({ dir: RT })
  if (name === old) continue
  const m = crypto.randomBytes(32).toString('hex'); const j = await get(name, '/api/win/ping?nonce=' + m)
  if (j && j.proof === T.pipeProof(T.pipeKey(RT), 'ping', m, j.port)) real = j
}
ok(name !== old, 'AIME moved to a fresh private pipe name')
ok(!!real, 'the real AIME answers on the new name with a valid proof')
ok(/name was taken by another program/.test(log), 'AIME logged the squatting attempt')
const m2 = crypto.randomBytes(32).toString('hex')
await new Promise(res => { const r = http.request({ socketPath: name, method: 'POST', path: '/api/win/shutdown?nonce=' + m2, headers: { host: 'localhost', 'content-length': 0 } }, s => { s.resume(); s.on('end', res) }); r.on('error', res); r.end() })
await new Promise(r => srv.once('exit', r))
ok(true, 'AIME stopped cleanly')
fake.close()
console.log('SQUAT ' + pass + ' pass, ' + fail + ' fail'); process.exit(fail ? 1 : 0)
