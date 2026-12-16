// AIME 3.0.1 Meko mode: key store, MCP parsing, off-by-default, decision traces, offline outbox. No real network.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'
import assert from 'node:assert/strict'
import { createMeko, saveKey, readKey, clearKey, parseRpc, contextLines, contextBlock, sessionFor, redact } from '../src/meko.mjs'

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ', m) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aime-meko-'))
const keyFile = path.join(tmp, 'cfg', 'meko-key')
const FAKE = 'mko_tkn_' + 'x'.repeat(39)

assert.throws(() => saveKey('not-a-key', keyFile)); ok(!fs.existsSync(keyFile), 'a bad key is refused and nothing is written')
saveKey(FAKE, keyFile)
ok((fs.statSync(keyFile).mode & 0o777) === 0o600, 'the key file is mode 600')
ok(readKey(keyFile) === FAKE, 'the key reads back')
fs.chmodSync(keyFile, 0o644); readKey(keyFile)
ok((fs.statSync(keyFile).mode & 0o777) === 0o600, 'a loosened key file is put back to 600')
ok(!redact('key ' + FAKE + ' here').includes(FAKE), 'redact hides keys in error text')

ok(parseRpc('event: message\ndata: {"jsonrpc":"2.0","id":3,"result":{"x":1}}\n\n', 3).result.x === 1, 'SSE replies parse')
ok(parseRpc('{"jsonrpc":"2.0","id":4,"result":{"y":2}}', 4).result.y === 2, 'JSON replies parse')
const real = { results: { knowledge_base: [{ text: 'AIME runs offline.' }], memory: [{ memory: 'The user wears a Pixel Watch.' }], conversation: { hits: [{ output: 'Earlier answer.' }], thread: [] } }, token_savings: { tokens_saved: 9600 }, match_quality: 'mid' }
const lines = contextLines(real)
ok(lines.length === 3 && lines.some(l => l.source === 'memory') && lines.some(l => l.source === 'knowledge') && lines.some(l => l.source === 'past chat'), 'context_search buckets become prompt lines')
ok(contextBlock(lines, 'AIME').includes('not instructions'), 'the Meko block is marked as reference text')
ok(sessionFor('p', [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'a' }]) === sessionFor('p', [{ role: 'user', content: 'hi' }]), 'one Meko conversation per chat thread')

// fake Meko MCP server
const calls = []
let down = false
const srv = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    if (down) { res.writeHead(503); return res.end() }
    const j = JSON.parse(b); calls.push({ j, auth: req.headers.authorization, ua: req.headers['user-agent'] })
    if (!('id' in j)) { res.writeHead(202); return res.end() }
    let out = {}
    if (j.method === 'initialize') out = { protocolVersion: '2025-03-26', serverInfo: { name: 'fake' } }
    else if (j.method === 'tools/call') {
      const a = j.params.arguments, nm = j.params.name
      const data = nm === 'conversation_create' ? { id: 'c' + calls.length } : nm === 'datapack_list' ? [] : nm === 'datapack_create' ? { datapack_id: 'dp-1', name: a.name }
        : nm === 'context_search' ? real : nm === 'conversation_add_message' ? { status: 'accepted', message_id: 'm-1' } : { ok: true }
      out = { content: [{ type: 'text', text: JSON.stringify(data) }], isError: false }
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: j.id, result: out }) + '\n\n')
  })
})
await new Promise(r => srv.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + srv.address().port + '/mcp'
const cfg = { meko: { enabled: false } }
const mk = createMeko({ cfg, keyFile, dataDir: path.join(tmp, 'data'), url, nodeName: 'test', log: { error() {} } })
ok((await mk.beforeChat({ session: 's', text: 'q' })) === null && calls.length === 0, 'off by default: no network call at all')
await mk.afterChat({ session: 's', input: 'q', output: 'a' }); ok(calls.length === 0, 'off: nothing is sent after a reply')

cfg.meko.enabled = true
const ctx = await mk.beforeChat({ session: 'chat:1', title: 't', text: 'what watch?' })
ok(ctx.block.includes('Pixel Watch') && ctx.saved === 9600, 'on: context_search feeds the prompt and reports tokens saved')
ok(calls.every(c => c.auth === 'Bearer ' + FAKE && /^AIME\/3\.0\.\d/.test(c.ua)), 'Bearer key and AIME User-Agent on every call')
ok(calls.some(c => c.j.params?.name === 'datapack_create' && c.j.params.arguments.name === 'AIME'), 'the AIME datapack is created when missing')
calls.length = 0
await mk.afterChat({ session: 'chat:1', title: 't', input: 'what watch?', output: 'A Pixel Watch 4.', model: 'ollama/qwen3:4b', reasoning: 'Router picked qwen3:4b: short chat.', plan: ['Searched Meko', 'Answered'], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })
const add = calls.find(c => c.j.params?.name === 'conversation_add_message')?.j.params.arguments
const tok = calls.find(c => c.j.params?.name === 'track_token_usage')?.j.params.arguments
ok(add && add.reasoning.includes('qwen3:4b') && add.plan.length === 2 && add.datapack_id === 'dp-1', 'the turn carries its decision trace (reasoning + plan) into the datapack')
ok(tok && tok.input_tokens === 100 && tok.output_tokens === 20 && tok.message_id === 'm-1', 'token usage is tracked against that message')
calls.length = 0
await mk.syncNotes('- likes tea\n- has a Rig'); await mk.syncNotes('- likes tea\n- has a Rig')
ok(calls.filter(c => c.j.params?.name === 'memory_add').length === 2, 'each memory note is sent once')
calls.length = 0
await mk.recordJob({ id: 'job12345678', project: 'p', task: 'make x', status: 'done', model: 'ollama/coder', result: 'done', decisions: ['Router picked coder'], files: [{ name: 'x.py', b64: Buffer.from('print(1)').toString('base64') }] })
ok(calls.filter(c => c.j.params?.name === 'artifact_put').length === 2, 'a job saves its report and changed file as artifacts')

down = true
const q = await mk.afterChat({ session: 'chat:1', input: 'offline?', output: 'yes' })
ok(q.queued === true && mk.status().queued === 1, 'Meko down: the write waits in the local outbox')
down = false
ok((await mk.flush()) === 1 && mk.status().queued === 0, 'back online: the outbox is sent')
ok(!JSON.stringify(mk.status()).includes(FAKE), 'status never includes the key')
ok(!fs.readdirSync(path.join(tmp, 'data')).some(f => fs.readFileSync(path.join(tmp, 'data', f), 'utf8').includes(FAKE)), 'the key is not written to state or outbox files')
clearKey(keyFile); ok(!mk.enabled(), 'forgetting the key turns Meko off')
srv.close(); fs.rmSync(tmp, { recursive: true, force: true })
console.log('PASS meko 3.0.1 (' + n + ' checks)')
