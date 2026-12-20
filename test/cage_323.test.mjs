// Regression tests for AIME 3.2.3 (venuspcs/cyberdeck-os#62 re-test findings)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { isProgressEvent, runDsh } from '../src/dsh.mjs'
import { proxyWithRepair } from '../src/toolfix.mjs'
import { readSystemMemory, isModelResident, effectiveNodeMemory, loadDecision, fits } from '../src/models.mjs'
import { DEFAULTS, loadProject } from '../src/config.mjs'

async function main() {
  // 1. Issue 1: isProgressEvent recognizes thinking, reasoning, read-only tool calls, deltas
  for (const type of ['thinking', 'reasoning', 'tool_call', 'tool_result', 'text', 'final', 'thinking_delta', 'content_delta', 'turn_start']) {
    assert.equal(isProgressEvent({ type }), true, `isProgressEvent should be true for ${type}`)
  }
  assert.equal(isProgressEvent({ type: 'stderr' }), false)
  assert.equal(isProgressEvent(null), false)
  console.log('  [1/6] PASS isProgressEvent covers thinking/reasoning/tool/delta events')

  // 2. Issue 1: proxyWithRepair streams upstream SSE reasoning tokens and fires onActivity
  const activities = []
  const sseUpstream = http.createServer((req, res) => {
    let body = ''
    req.on('data', d => { body += d })
    req.on('end', () => {
      const parsed = JSON.parse(body)
      assert.equal(parsed.stream, true, 'proxyWithRepair should request stream:true upstream when client wants SSE')
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      const chunks = [
        { choices: [{ index: 0, delta: { reasoning: 'Checking book-page.html line 4...' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: { reasoning: ' Found author name defect.' }, finish_reason: null }] },
        { choices: [{ index: 0, delta: { content: 'Audit complete: found 7 defects.' }, finish_reason: 'stop' }] },
      ]
      let i = 0
      const iv = setInterval(() => {
        if (i < chunks.length) {
          res.write('data: ' + JSON.stringify(chunks[i++]) + '\n\n')
        } else {
          clearInterval(iv)
          res.end('data: [DONE]\n\n')
        }
      }, 30)
    })
  })
  await new Promise(r => sseUpstream.listen(0, '127.0.0.1', r))
  const upPort = sseUpstream.address().port
  const proxySrv = http.createServer((req, res) => {
    let raw = ''
    req.on('data', d => { raw += d })
    req.on('end', () => {
      const b = JSON.parse(raw)
      proxyWithRepair({ baseURL: `http://127.0.0.1:${upPort}/v1`, headers: {} }, b.model, b, res, {
        heartbeatMs: 50,
        onActivity: ev => activities.push(ev.type),
      })
    })
  })
  await new Promise(r => proxySrv.listen(0, '127.0.0.1', r))
  const pxPort = proxySrv.address().port
  const pxResp = await fetch(`http://127.0.0.1:${pxPort}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'qwen3:14b', stream: true, messages: [{ role: 'user', content: 'audit' }] }),
  })
  const pxText = await pxResp.text()
  sseUpstream.close()
  proxySrv.close()
  assert.ok(activities.includes('thinking'), 'proxyWithRepair must emit thinking activity')
  assert.ok(activities.includes('token'), 'proxyWithRepair must emit token activity')
  assert.match(pxText, /Checking book-page.html line 4/)
  assert.match(pxText, /Audit complete: found 7 defects/)
  console.log('  [2/6] PASS proxyWithRepair upstream SSE streaming + onActivity for thinking/content tokens')

  // 3. Issue 1: runDsh watchdog keeps active thinking/read-only jobs alive, still kills dead hangs
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aime-cage323-'))
  try {
    const activeScript = path.join(tmpDir, 'mock-dsh-active.mjs')
    fs.writeFileSync(activeScript, `#!/usr/bin/env node
console.log(JSON.stringify({ type: 'tool_call', tool: 'read', input: { path: 'book-page.html' } }));
console.log(JSON.stringify({ type: 'tool_result', status: 'ok', result: '<html>...</html>' }));
setTimeout(() => {
  console.log(JSON.stringify({ type: 'final', text: 'Found 12 defects in read-only audit. TASK COMPLETE', reason: { kind: 'completed' } }));
  process.exit(0);
}, 750);
`, { mode: 0o755 })
    const hungScript = path.join(tmpDir, 'mock-dsh-hung.mjs')
    fs.writeFileSync(hungScript, `#!/usr/bin/env node
setTimeout(() => process.exit(0), 5000);
`, { mode: 0o755 })
    const proj = { name: 'audit-proj', dir: tmpDir, skills: [] }
    const patchFile = path.join(tmpDir, 'patch.yml')
    fs.writeFileSync(patchFile, '')
    const prevTest = process.env.AIME_TEST
    process.env.AIME_TEST = '1'
    try {
      // Active thinking tokens via llmActivity keep the run alive past noProgressMs (300ms) for 750ms
      const llmActivity = { inFlight: 1, lastActivity: Date.now(), lastTokenAt: Date.now(), tokens: 0 }
      const pump = setInterval(() => {
        llmActivity.lastActivity = Date.now()
        llmActivity.lastTokenAt = Date.now()
        llmActivity.tokens++
      }, 100)
      const activeRes = await runDsh(
        { dsh: { bin: activeScript, profile: 'headless', permissionMode: 'read-only' }, listen: { port: 8765 } },
        proj, patchFile, 'Audit files', () => {}, {}, null,
        { unsandboxed: true, llmActivity, noProgressMs: 300, watchdogTickMs: 60 }
      )
      clearInterval(pump)
      assert.equal(activeRes.code, 0, 'Active thinking/read-only job must NOT be killed by watchdog')
      assert.equal(activeRes.stopped, undefined)
      assert.match(activeRes.final, /Found 12 defects/)

      // Genuinely hung process (no stdout, no llmActivity updates) IS stopped cleanly
      const hungRes = await runDsh(
        { dsh: { bin: hungScript, profile: 'headless', permissionMode: 'read-only' }, listen: { port: 8765 } },
        proj, patchFile, 'Audit files', () => {}, {}, null,
        { unsandboxed: true, llmActivity: { inFlight: 0, lastActivity: Date.now() - 500, lastTokenAt: 0, tokens: 0 }, noProgressMs: 250, watchdogTickMs: 50 }
      )
      assert.notEqual(hungRes.code, 0, 'Genuinely hung job must still be killed by watchdog')
      assert.match(hungRes.stopped || hungRes.final, /no model output, thinking, or tool activity/i)
    } finally {
      if (prevTest === undefined) delete process.env.AIME_TEST
      else process.env.AIME_TEST = prevTest
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
  console.log('  [3/6] PASS watchdog preserves active thinking/read-only jobs & kills genuinely hung loops')

  // 4. Issue 2: Unified readSystemMemory (MemAvailable + cgroup v2/v1)
  const meminfoSample = 'MemTotal:       64000000 kB\nMemFree:         4000000 kB\nMemAvailable:   41628467 kB\n'
  const hostOnly = readSystemMemory({ meminfoText: meminfoSample, cgroupV2Max: null, cgroupV2Current: null, cgroupV1Limit: null, cgroupV1Usage: null })
  assert.equal(hostOnly.ramAvailGB, 39.7, 'MemAvailable should parse as 39.7 GB (not MemFree 3.8 GB)')
  assert.equal(hostOnly.ramTotalGB, 61.0)

  const cgV2 = readSystemMemory({
    meminfoText: meminfoSample,
    cgroupV2Max: String(32 * 1073741824),
    cgroupV2Current: String(12 * 1073741824),
    cgroupV2Stat: 'anon 8000000000\ninactive_file 2147483648\n',
  })
  assert.equal(cgV2.ramTotalGB, 32.0, 'cgroup v2 memory.max should cap total RAM')
  assert.equal(cgV2.ramAvailGB, 22.0, 'cgroup v2 available RAM should credit reclaimable inactive_file')
  console.log('  [4/6] PASS unified readSystemMemory (MemAvailable + cgroup v2/v1)')

  // 5. Issue 2: Route planner and 409 load guard agree on free RAM & resident models
  assert.equal(isModelResident([{ name: 'qwen3-coder-aime:30b', sizeGB: 18.1 }], 'qwen3-coder:30b'), true)
  assert.equal(isModelResident([{ name: 'qwen3-coder:30b', sizeGB: 18.1 }], 'qwen3-coder-aime:30b'), true)
  const memAfterLoad = { ramAvailGB: 21.6, ramTotalGB: 61.0, vramFreeGB: 0, vramTotalGB: 0, gpu: false, gpuKind: 'none' }
  const loadedSelf = [{ name: 'qwen3-coder:30b', sizeGB: 18.1 }]
  const decSelf = loadDecision({ model: 'qwen3-coder:30b', sizeGB: 18.55, paramsB: 30, mem: memAfterLoad, loaded: loadedSelf, swap: { present: true }, marginGB: 2 })
  assert.equal(decSelf.ok, true, 'Already-resident qwen3-coder:30b must NEVER be refused with 409')
  assert.equal(decSelf.resident, true)

  const loadedOther = [{ name: 'qwen3:14b', sizeGB: 18.1 }]
  const planNodeMem = effectiveNodeMemory(memAfterLoad, loadedOther, 'qwen3-coder:30b')
  const planFit = fits({ sizeGB: 18.55, nodeMem: planNodeMem }, { marginGB: 2 })
  const loadDec = loadDecision({ model: 'qwen3-coder:30b', sizeGB: 18.55, paramsB: 30, mem: memAfterLoad, loaded: loadedOther, swap: { present: true }, marginGB: 2 })
  assert.equal(planFit.ok, true, 'Route plan should see 21.6 + 18.1 = 39.7 GB free')
  assert.equal(loadDec.ok, true, 'Load guard must agree with route plan (39.7 GB free)')
  assert.match(planFit.why, /39.7 GB free/)
  assert.match(loadDec.why, /39.7 GB free/)
  assert.deepEqual(loadDec.unload, ['qwen3:14b'])
  console.log('  [5/6] PASS route planner and loadDecision report identical 39.7 GB free & never 409 resident models')

  // 6. Issue 3: Opt-in fallback (disabled by default) + explicit actual-model labeling
  assert.equal(DEFAULTS.router.allowFallback, false, 'router.allowFallback must default to false')
  const srvSrc = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'server.mjs'), 'utf8')
  assert.ok(srvSrc.includes('isFallbackAllowed(cfg, project, job)'), 'startJob must gate fallback on isFallbackAllowed')
  assert.match(srvSrc, /Automatic fallback to a smaller model is disabled by default/, 'clear actionable error when fallback is disabled')
  assert.match(srvSrc, /Fallback model used:/, 'fallback banner must label actual model when fallback is opted in')
  assert.match(srvSrc, /aime_used_fallback/, 'SSE/JSON API responses must carry actual model & fallback metadata')
  const guiSrc = fs.readFileSync(path.join(import.meta.dirname, '..', 'gui', 'index.html'), 'utf8')
  assert.match(guiSrc, /j.actualModel/, 'GUI must display actualModel badge')
  assert.match(guiSrc, /j.usedFallback/, 'GUI must indicate when a fallback model was used')
  console.log('  [6/6] PASS opt-in fallback default=false + explicit actual-model labeling in API/SSE/GUI')

  console.log('PASS cage_323 (all 6 checks verified)')
}

main().catch(e => { console.error(e); process.exit(1) })
