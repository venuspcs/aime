// AIME 3.0.2 Meko recall: remember requests, wider conversation search with fallback, memories first, facts block. No real network.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'
import assert from 'node:assert/strict'
import { createMeko, saveKey, rememberIntent, aboutUser, factLines, factsBlock, userPart, sessionFor, HIT_DISTANCE, HIT_DISTANCE_WIDE, tokensSaved } from '../src/meko.mjs'

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ', m) }
const TRUCK = 'Remember my truck is a 2021 Ford F150 Long Bed single cab 2 wheel drive and is white!'
ok(aboutUser(rememberIntent(TRUCK)) === "The user's truck is a 2021 Ford F150 Long Bed single cab 2 wheel drive and is white", '"Remember my truck ..." becomes a fact about the user')
ok(aboutUser(rememberIntent('note that I am allergic to penicillin')) === 'The user is allergic to penicillin', '"note that ..." is a remember request')
ok(rememberIntent('my dog is named Rex') === 'my dog is named Rex', '"my X is ..." is a remember request')
for (const q of ['what truck do I have', 'Remember what my truck is?', 'my code is broken', 'remember to fix the app', 'build me an app', 'do you remember me']) ok(rememberIntent(q) === null, 'not a remember request: ' + q)
ok(userPart('what truck?\n\nI don\'t know, I am offline.') === 'what truck?', 'old assistant replies are stripped from past-chat hits')
const ctx = { results: { memory: [{ memory: 'The user lives in Alabama.' }], knowledge_base: [], conversation: { hits: [{ content: TRUCK + '\n\nI don\'t recall discussing your truck.' }, { content: 'what truck do I have\n\nI don\'t have any information' }] } } }
const f = factLines({ ctx, memories: { results: [{ memory: "The user's truck is a white 2021 Ford F150" }] }, query: 'what truck do I have' })
ok(f.lines[0].source === 'memory' && f.lines[0].text.includes('F150'), 'memories rank first')
ok(f.lines.some(l => l.source === 'past chat' && l.text.startsWith('Remember my truck')) && !f.lines.some(l => /don.t (recall|have)/.test(l.text)), 'past chats keep what the user said, never the old replies')
ok(!f.lines.some(l => l.text === 'what truck do I have'), 'the same question is not fed back as a fact')
ok(f.raw.memory === 2 && f.raw.conversation === 2, 'raw hit counts are kept for the trace')
const blk = factsBlock(f.lines)
ok(blk.startsWith('Known facts about the user (from Meko') && /Do not say you do not know/.test(blk), 'facts block tells the model to use the facts')
ok(sessionFor('scratch', [{ role: 'user', content: 'a' }], 'abc123def') === sessionFor('scratch', [{ role: 'user', content: 'b' }], 'abc123def'), 'Clear keeps the conversation: same chat id, same Meko conversation')
ok(sessionFor('scratch', [], 'abc123def') !== sessionFor('scratch', [], 'fff999eee'), 'New chat starts a new Meko conversation')

// fake Meko: narrow search finds nothing, wide search finds the truck turn; memory_search finds the truck memory once saved
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aime-meko302-'))
const keyFile = path.join(tmp, 'k'); saveKey('mko_tkn_' + 'y'.repeat(39), keyFile)
const calls = []; const mems = []
const srv = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => {
  const j = JSON.parse(b); if (!('id' in j)) { res.writeHead(202); return res.end() }
  let data = {}
  if (j.method === 'tools/call') {
    const a = j.params.arguments, nm = j.params.name; calls.push({ nm, a })
    if (nm === 'conversation_create') data = { id: 'c-' + a.session_id.slice(5, 13) }
    else if (nm === 'datapack_list') data = [{ datapack_id: 'dp-1', datapack_name: 'AIME' }]
    else if (nm === 'memory_add') { mems.push({ memory: a.text }); data = { results: [{ memory: a.text, event: 'ADD' }] } }
    else if (nm === 'memory_search') data = { results: mems.filter(m => /truck/i.test(a.query) && /truck/i.test(m.memory)) }
    else if (nm === 'context_search') data = { results: { memory: [], knowledge_base: [], conversation: { hits: a.conversation_hit_distance >= 2 ? [{ content: TRUCK + '\n\nI don\'t recall discussing your truck.' }] : [], thread: [] } }, match_quality: 'mid', token_savings: { tokens_saved: 0, memory: { tokens_saved: 400 }, conversation: { tokens_saved: 100 } } }
    else if (nm === 'conversation_add_message') data = { status: 'accepted', message_id: 'm1' }
    else data = { ok: true }
  }
  const out = j.method === 'tools/call' ? { content: [{ type: 'text', text: JSON.stringify(data) }], isError: false } : { protocolVersion: '2025-03-26' }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: j.id, result: out }))
}) })
await new Promise(r => srv.listen(0, '127.0.0.1', r))
const cfg = { meko: { enabled: true } }
const mk = createMeko({ cfg, keyFile, dataDir: path.join(tmp, 'd'), url: 'http://127.0.0.1:' + srv.address().port + '/mcp', nodeName: 't', log: { error() {} } })
ok(tokensSaved({ token_savings: { tokens_saved: 0, memory: { tokens_saved: 400 }, knowledge_base: { tokens_saved: 0 }, conversation: { tokens_saved: 50 } } }) === 450, 'top-level tokens_saved 0 -> per-bucket savings are added up')
ok(tokensSaved({ token_savings: { tokens_saved: 0 }, results: { memory: { tokens_saved: 400, hits: [] } } }) === 400, 'per-bucket savings under results are counted too')
ok(tokensSaved({ token_savings: { tokens_saved: 120, memory: { tokens_saved: 400 } } }) === 120, 'a non-zero top-level total is used as is')
ok(tokensSaved(null) === 0 && tokensSaved({}) === 0, 'no savings info -> 0')
const r1 = await mk.beforeChat({ session: 'chat:x:id:new1', title: 'q', text: 'what truck do I have' })
const cs = calls.filter(c => c.nm === 'context_search')
ok(cs[0].a.conversation_hit_distance === HIT_DISTANCE && HIT_DISTANCE >= 0.6 && HIT_DISTANCE <= 0.8 && cs[0].a.limit >= 10, 'first search uses a looser cutoff (0.6-0.8) and a higher limit')
ok(cs[1]?.a.conversation_hit_distance === HIT_DISTANCE_WIDE, 'no facts -> one wide fallback search at 2.0')
ok(r1.block.includes('F150') && r1.wide === true, 'what truck do I have: the truck fact comes back from the earlier chat (wide fallback)')
ok(r1.saved === 500 && mk.status().tokensSaved === 500, 'beforeChat and Settings show the per-bucket savings (not about 0)')
ok(mk.status().lastSearch.used >= 1 && mk.status().lastSearch.raw.conversation === 1, 'Settings can show the last search (raw vs used)')
const saved = await mk.remember(rememberIntent(TRUCK))
ok(saved.saved === 'meko' && calls.some(c => c.nm === 'memory_add' && c.a.text.startsWith("The user's truck")), 'Remember -> memory_add, reported as saved to Meko')
calls.length = 0
const r2 = await mk.beforeChat({ session: 'chat:x:id:new2', title: 'q', text: 'what truck do I have' })
ok(r2.lines[0].source === 'memory' && r2.block.includes("The user's truck is a 2021 Ford F150") && !r2.wide, 'after Remember: what truck do I have -> the truck memory, first, no fallback needed')
ok(calls.some(c => c.nm === 'memory_search'), 'memory_search runs beside context_search')
const before = mk.status().tokensSaved; const sr = await mk.search('truck')
ok(sr.tokens_saved_total === 500 && mk.status().tokensSaved === before + 500, 'search adds the per-bucket savings too')
cfg.meko.enabled = false
ok((await mk.remember('my cat is Tom')).saved === 'off', 'Meko off -> saved on this computer only')
srv.close(); fs.rmSync(tmp, { recursive: true, force: true })
console.log('PASS meko 3.0.2 (' + n + ' checks)')
