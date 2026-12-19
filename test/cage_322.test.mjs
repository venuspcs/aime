// Regression tests for AIME 3.2.2 (venuspcs/cyberdeck-os#62 cage-trial re-test findings)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { probeArgs, probeClosed } from '../src/agentsandbox.mjs'
import { writePatch, isolatedEnv } from '../src/dsh.mjs'
import { repairToolCalls, proxyWithRepair } from '../src/toolfix.mjs'
import { procNvidiaGpus } from '../src/nvidia.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aime-cage322-'))

try {
  // 1. Sandbox probe script parses cleanly and executes
  const [probeBin, probeFlag, probeSrc] = probeArgs()
  assert.equal(probeFlag, '-e')
  assert.doesNotThrow(() => new Function(probeSrc), 'probeArgs()[2] must parse as valid JS')
  const probeRun = spawnSync(probeBin, [probeFlag, probeSrc], { encoding: 'utf8', timeout: 5000 })
  assert.equal(probeRun.status, 0, 'probe script must exit 0: ' + probeRun.stderr)
  assert.match(probeRun.stdout, /HOST_(BLOCKED|OK)\nNET_(BLOCKED|OK)\n/, 'probe must emit both markers on separate lines')
  assert.equal(probeClosed('HOST_BLOCKED\nNET_BLOCKED\n'), true)
  console.log('  [1/6] PASS sandbox probe parse + execution')

  // 2 & 3 & 4. Preload + dsh end-to-end: no UND_ERR_INVALID_ARG, SSE ': keepalive' comments skipped,
  //    web_fetch/todo_write disabled, and local model invokes read tool on project file!
  const projDir = path.join(tmp, 'proj')
  fs.mkdirSync(projDir, { recursive: true })
  fs.writeFileSync(path.join(projDir, 'audit-target.txt'), 'PLANTED_DEFECT_MARKER_42\n')

  const capturedReqs = []
  const mockSrv = http.createServer((req, res) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      capturedReqs.push(body)
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' })
      // Inject proxy SSE comment lines (including event+comment+blank edge case)
      res.write(': stream open\n\n')
      res.write(': keepalive\n\n')
      res.write('event: message\n: keepalive\n\n')
      if (capturedReqs.length === 1) {
        // Turn 1: model calls read tool on audit-target.txt
        res.write('data: ' + JSON.stringify({
          id: 'c1', object: 'chat.completion.chunk', model: body.model,
          choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'call_read1', type: 'function', function: { name: 'read', arguments: JSON.stringify({ file_path: 'audit-target.txt' }) } }] }, finish_reason: null }]
        }) + '\n\n')
        res.write('data: ' + JSON.stringify({
          id: 'c1', object: 'chat.completion.chunk', model: body.model,
          choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }]
        }) + '\n\n')
      } else {
        // Turn 2: confirm tool result reached the model
        const toolMsg = body.messages.find(m => m.role === 'tool')
        const sawMarker = toolMsg && String(toolMsg.content).includes('PLANTED_DEFECT_MARKER_42')
        res.write('data: ' + JSON.stringify({
          id: 'c2', object: 'chat.completion.chunk', model: body.model,
          choices: [{ index: 0, delta: { role: 'assistant', content: sawMarker ? 'FOUND: PLANTED_DEFECT_MARKER_42' : 'MISSING' }, finish_reason: 'stop' }]
        }) + '\n\n')
      }
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise(r => mockSrv.listen(0, '127.0.0.1', r))
  const mockPort = mockSrv.address().port

  const proj = { name: 'cage322', dir: projDir, skills: [] }
  const patch = writePatch(proj, { baseURL: 'http://127.0.0.1:' + mockPort + '/v1', providerId: 'ollama' }, 'qwen3:14b')
  const dshBin = path.join(ROOT, 'node_modules', '.bin', 'dsh')
  const netPreload = new URL('../src/dsh-net-preload.mjs', import.meta.url).href
  const env = {
    ...process.env,
    AIME_LLM_KEY: 'ollama',
    NODE_OPTIONS: '--import=' + netPreload,
    ...isolatedEnv(proj, { dataDir: path.join(tmp, 'dsh-data') }),
  }
  delete env.AIME_UNDICI_TIMEOUT_MS // shipped default: unset

  const dshRun = await new Promise(resolve => {
    const p = spawn(dshBin, ['--profile', 'headless', '--patch', patch, '--json', '--permission-mode', 'workspace-write', '--approval-policy', 'never', 'Audit audit-target.txt'], { cwd: projDir, env })
    let out = '', err = ''
    p.stdout.on('data', d => out += d)
    p.stderr.on('data', d => err += d)
    p.on('close', code => resolve({ code, out, err }))
  })
  mockSrv.close()

  assert.equal(dshRun.code, 0, 'dsh with preload must exit 0 (stderr: ' + dshRun.err + ')')
  assert.doesNotMatch(dshRun.err + dshRun.out, /UND_ERR_INVALID_ARG|onRequestStart|PI_AI_ERROR|malformed server-sent/i)
  assert.match(dshRun.out, /PLANTED_DEFECT_MARKER_42/, 'dsh must execute read tool and return file marker')
  assert.equal(capturedReqs.length, 2, 'must make exactly 2 turns (no extra session-title-llm call)')
  const toolNames = (capturedReqs[0].tools || []).map(t => t.function?.name)
  assert.equal(toolNames.includes('read'), true, 'read tool must be present')
  assert.equal(toolNames.includes('web_fetch'), false, 'web_fetch must be disabled in offline sandbox')
  assert.equal(toolNames.includes('todo_write'), false, 'todo_write must be disabled in lean local mode')
  console.log('  [2/6] PASS dsh + preload (0 UND_ERR_INVALID_ARG, tools=' + toolNames.length + ': ' + toolNames.join(',') + ')')
  console.log('  [3/6] PASS SSE ": keepalive" / ": stream open" comment stripping')

  // 4. proxyWithRepair flushes SSE headers immediately & emits heartbeats during slow CPU generation
  const slowUpstream = http.createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({
          id: 'slow1', object: 'chat.completion', model: 'qwen3:14b',
          choices: [{ index: 0, message: { role: 'assistant', content: '<think>need to read file</think><tool_call>{"name":"read","arguments":{"path":"audit-target.txt"}}</tool_call>' }, finish_reason: 'stop' }]
        }))
      }, 450)
    })
  })
  await new Promise(r => slowUpstream.listen(0, '127.0.0.1', r))
  const slowPort = slowUpstream.address().port

  const proxySrv = http.createServer((req, res) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      const b = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      proxyWithRepair({ baseURL: 'http://127.0.0.1:' + slowPort + '/v1', headers: {} }, b.model, b, res, { heartbeatMs: 120, projectDir: projDir })
    })
  })
  await new Promise(r => proxySrv.listen(0, '127.0.0.1', r))
  const proxyPort = proxySrv.address().port

  const t0 = Date.now()
  const proxyRes = await fetch('http://127.0.0.1:' + proxyPort + '/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'qwen3:14b', stream: true, messages: [{ role: 'user', content: 'audit' }], tools: [{ type: 'function', function: { name: 'read' } }] }),
  })
  const headersMs = Date.now() - t0
  assert.equal(proxyRes.status, 200)
  assert.ok(headersMs < 250, 'SSE headers must flush immediately, took ' + headersMs + 'ms')
  const sseBody = await proxyRes.text()
  proxySrv.close()
  slowUpstream.close()
  assert.match(sseBody, /"name":"read"/, 'proxyWithRepair must repair <think>+<tool_call> into real tool_calls')
  assert.match(sseBody, /"finish_reason":"tool_calls"/, 'finish_reason must be tool_calls')
  const dataLines = sseBody.split('\n').filter(l => l.startsWith('data: ') && l !== 'data: [DONE]')
  assert.ok(dataLines.length >= 4, 'expected initial chunk + heartbeats + repaired tool_call, got ' + dataLines.length)
  console.log('  [4/6] PASS proxyWithRepair immediate SSE headers (' + headersMs + 'ms) + heartbeats (' + dataLines.length + ' chunks)')

  // 5. Qwen3 XML <function=...> + <think> + stray <tool_call> cleanup
  const readTools = [{ type: 'function', function: { name: 'read' } }, { type: 'function', function: { name: 'bash' } }]
  const xmlMsg = repairToolCalls({ role: 'assistant', content: '<tool_call><function=read><parameter=path>pkg/index.js</parameter></function></tool_call>' }, readTools)
  assert.equal(xmlMsg.tool_calls?.[0]?.function?.name, 'read')
  assert.equal(JSON.parse(xmlMsg.tool_calls[0].function.arguments).path, 'pkg/index.js')
  const strayMsg = repairToolCalls({ role: 'assistant', content: 'Sorry, I cannot fetch that.\n<tool_call>' }, readTools)
  assert.equal(strayMsg.tool_calls, undefined)
  assert.equal(strayMsg.content, 'Sorry, I cannot fetch that.')
  const blockedBash = repairToolCalls({ role: 'assistant', content: '<tool_call>{"name":"bash","arguments":{"command":"id"}}</tool_call>' }, readTools)
  assert.equal(blockedBash.tool_calls, undefined, 'DANGEROUS bash must remain blocked from text repair')
  console.log('  [5/6] PASS Qwen3 <think>/<tool_call>/XML repair + stray tag cleanup')

  // 6. Hardware detection must NOT report host NVIDIA GPU in a container with no /dev/nvidia*
  const fakeProc = path.join(tmp, 'proc-nvidia')
  const cardDir = path.join(fakeProc, '0000:01:00.0')
  fs.mkdirSync(cardDir, { recursive: true })
  fs.writeFileSync(path.join(cardDir, 'information'), 'Model: NVIDIA GeForce RTX 3070\n')
  const emptyDev = path.join(tmp, 'empty-dev')
  fs.mkdirSync(emptyDev, { recursive: true })
  assert.deepEqual(procNvidiaGpus(fakeProc, emptyDev), [], 'must return [] when /dev has no nvidiactl/nvidia0')
  fs.writeFileSync(path.join(emptyDev, 'nvidiactl'), '')
  const withDev = procNvidiaGpus(fakeProc, emptyDev)
  assert.equal(withDev.length, 1)
  assert.equal(withDev[0].vramGB, 8)
  console.log('  [6/6] PASS container GPU detection (no false nvidia/8GB without /dev/nvidia*)')

  console.log('PASS cage_322 (all 6 findings verified)')
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
