// AIME 3.1.0 native Windows support: the platform-neutral pieces, tested on any OS.
import assert from 'node:assert/strict'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
import { windowsNameOk, resolveProjectDir } from '../src/guard.mjs'
import { windowsPipeName, pipeKey, pipeProof, rotatePipeKey } from '../src/apitoken.mjs'
for (const n of ['CON', 'con.txt', 'NUL', 'Com1', 'LPT9.log', 'a:b', 'C:x', 'x.', 'x ', 'a/b?', 'a<b', 'conin$']) assert.equal(windowsNameOk(n), false, n)
for (const n of ['ok', 'my project', 'a/b', 'console', 'com10x', 'nul-ish']) assert.equal(windowsNameOk(n), true, n)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aime-win-'))
assert.throws(() => resolveProjectDir(tmp, '../x'), /bad project/)
assert.ok(resolveProjectDir(tmp, 'fine').endsWith('fine'))
const name = windowsPipeName({ dir: tmp, user: 'Richard Colbert' })
assert.match(name, /^\\\\\.\\pipe\\aime-api-richard-colbert-[0-9a-f]{32}$/)
assert.equal(windowsPipeName({ dir: tmp, user: 'Richard Colbert' }), name, 'stable while the key is unchanged')
assert.notEqual(windowsPipeName({ dir: tmp, user: 'someone' }).slice(-32), name.slice(-32), 'per user')
const k = pipeKey(tmp)
assert.match(k, /^[0-9a-f]{64}$/)
assert.notEqual(pipeProof(k, 'ping', 'aa', 8765), pipeProof(k, 'ping', 'ab', 8765))
assert.equal(pipeProof(k, 'ping', 'aa', 8765), pipeProof(k, 'ping', 'aa', '8765'))
rotatePipeKey(tmp)
assert.notEqual(windowsPipeName({ dir: tmp, user: 'Richard Colbert' }), name, 'a new key gives a new pipe name')
fs.writeFileSync(path.join(tmp, 'pipe-key'), 'garbage')
assert.match(pipeKey(tmp), /^[0-9a-f]{64}$/, 'a damaged key is replaced')
fs.rmSync(tmp, { recursive: true, force: true })
console.log('win_310 OK')
