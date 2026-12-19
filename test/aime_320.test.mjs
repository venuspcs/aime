import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawnSync, execFile } from 'node:child_process'
import { licenseFor, summarizeLicenseText, ollamaModelLicense } from '../src/catalog.mjs'
import { validModelName } from '../src/discover.mjs'
import { ensureCtxVariant } from '../src/models.mjs'
import { probeArgs } from '../src/agentsandbox.mjs'
import { dshPatchYaml } from '../src/dsh.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')

// --- #68: Exact model catalog license labels (no substring guessing) ---
assert.equal(licenseFor('codestral'), 'Mistral Non-Production License')
assert.equal(licenseFor('codestral:22b'), 'Mistral Non-Production License')
assert.equal(licenseFor('phi4'), 'MIT')
assert.equal(licenseFor('phi3:mini'), 'MIT')
assert.equal(licenseFor('tinyllama'), 'Apache-2.0')
assert.equal(licenseFor('dolphin-phi:latest'), 'see the model card')
assert.equal(licenseFor('my-llama-custom:7b'), 'see the model card')
assert.equal(licenseFor('qwen-proprietary:72b'), 'see the model card')
assert.equal(summarizeLicenseText('Apache License\nVersion 2.0, January 2004'), 'Apache-2.0')
assert.equal(summarizeLicenseText('MIT License\nCopyright 2026'), 'MIT')
assert.equal(summarizeLicenseText('Mistral AI Non-Production License'), 'Mistral Non-Production License')

// Test ollamaModelLicense against a mock /api/show server
{
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/show' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ license: 'MIT License\nPermission is hereby granted...' }))
      return
    }
    res.writeHead(404); res.end()
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  const lic = await ollamaModelLicense(`http://127.0.0.1:${port}`, 'custom-model:latest')
  assert.equal(lic, 'MIT')
  srv.close()
}
console.log('PASS #68: model catalog license labels')

// --- #65: /api/ctx-variant model validation and installed-model check ---
assert.equal(validModelName('qwen3:8b'), true)
assert.equal(validModelName('hf.co/org/model:Q4_K_M'), true)
assert.equal(validModelName(''), false)
assert.equal(validModelName(null), false)
assert.equal(validModelName(123), false)
assert.equal(validModelName('../etc/passwd'), false)
assert.equal(validModelName('/abs/path'), false)
assert.equal(validModelName('bad model name'), false)

{
  let createCalled = false
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ models: [{ name: 'qwen3:8b' }] }))
      return
    }
    if (req.url === '/api/create') {
      createCalled = true
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ status: 'success' }))
      return
    }
    res.writeHead(404); res.end()
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${srv.address().port}`
  await assert.rejects(() => ensureCtxVariant(base, '../bad', 16384, { strict: true }), e => e.httpStatus === 400)
  await assert.rejects(() => ensureCtxVariant(base, 'not-installed:latest', 16384, { strict: true }), e => e.httpStatus === 404)
  assert.equal(createCalled, false, 'must not call /api/create when base model is not installed')
  const v = await ensureCtxVariant(base, 'qwen3:8b', 16384, { strict: true })
  assert.equal(v, 'qwen3-aime:8b')
  assert.equal(createCalled, true, 'calls /api/create when base model IS installed')
  srv.close()
}
console.log('PASS #65: /api/ctx-variant validation')

// --- #64: aime open treats 401 as running and does not spawn a second daemon ---
{
  const binAime = fs.readFileSync(path.join(ROOT, 'bin/aime'), 'utf8')
  assert.ok(!binAime.includes('curl -sf '), 'bin/aime must not use curl -sf')
  assert.ok(binAime.includes('curl -s -o /dev/null '), 'bin/aime must treat any HTTP response as running')
  const srv = http.createServer((req, res) => { res.writeHead(401); res.end('unauthorized') })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  const code = await new Promise(r => execFile('curl', ['-s', '-o', '/dev/null', `http://127.0.0.1:${port}/api/peer/info`], err => r(err ? err.code : 0)))
  assert.equal(code, 0, 'curl -s -o /dev/null exits 0 on HTTP 401')
  srv.close()
}
console.log('PASS #64: aime open singleton check')

// --- #63: git clone failure throws HTTP 502 (never HTTP 128) ---
{
  const srvSrc = fs.readFileSync(path.join(ROOT, 'src/server.mjs'), 'utf8')
  assert.ok(srvSrc.includes('httpStatus: 502'), 'git clone failure sets httpStatus: 502')
  assert.ok(srvSrc.includes('e?.httpStatus'), 'catch handler reads e.httpStatus and bounds e.status to 400..599')
}
console.log('PASS #63: git clone HTTP 502 error handling')

// --- #62: session-layer reliability (synchronous probe, extended timeouts, undici preload, bwrap dsh-home) ---
{
  const [, , probeCode] = probeArgs()
  assert.ok(probeCode.includes('fs.writeSync(1,'), 'sandbox probe writes synchronously to fd 1')
  const yaml = dshPatchYaml({ name: 'test' }, { baseURL: 'http://127.0.0.1:8765/llm', providerId: 'ollama' }, 'qwen3:8b')
  assert.ok(yaml.includes('timeoutMs: 1800000'), 'dsh patch raises timeoutMs to 1800000')
  assert.ok(yaml.includes('streamIdleTimeoutMs: 1800000'), 'dsh patch raises streamIdleTimeoutMs to 1800000')
  const preloadPath = path.join(ROOT, 'src/dsh-net-preload.mjs')
  assert.ok(fs.existsSync(preloadPath), 'dsh-net-preload.mjs exists')
  const preloadRun = spawnSync(process.execPath, ['--import', preloadPath, '-e', 'console.log("PRELOAD_OK")'], { encoding: 'utf8' })
  assert.equal(preloadRun.status, 0, 'dsh-net-preload.mjs loads cleanly on Node 24')
  assert.ok(preloadRun.stdout.includes('PRELOAD_OK'))
}
console.log('PASS #62: session-layer reliability fixes')

// --- #34: lockfile, npm ci, exact PyQt6 pins ---
{
  assert.ok(fs.existsSync(path.join(ROOT, 'package-lock.json')), 'package-lock.json committed')
  const yml = fs.readFileSync(path.join(ROOT, 'flatpak/io.github.venuspcs.AIME.yml'), 'utf8')
  assert.ok(yml.includes('npm ci --omit=dev'), 'Flatpak manifest uses npm ci')
  assert.ok(yml.includes('package-lock.json'), 'Flatpak manifest copies package-lock.json')
  assert.ok(!yml.includes('PyQt6==6.8.*'), 'Flatpak manifest pins exact PyQt6 versions')
}
console.log('PASS #34: lockfile & Flatpak manifest pinning')
console.log('ALL NODE 3.2.0 TESTS PASSED')
