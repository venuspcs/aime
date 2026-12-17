// AIME 3.1.0 Private Shared Memory: crypto, offline-by-default, multi-device sync, conflicts, tampering, revocation, recovery.
// Runs the real aime-private-memory Worker (server/private-memory) in-process over an in-memory SQLite D1 stand-in. No real network.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import * as PM from '../src/privmem.mjs'
import { route } from '../server/private-memory/src/worker.js'
import { makeDB } from '../server/private-memory/test/d1mock.mjs'

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ', m) }
const rejects = async (p, re, m) => { let e = null; try { await p } catch (x) { e = x } ok(e && re.test(String(e.message)), m + (e ? '' : ' (no error)')) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aime-psm-'))
const URL0 = 'https://psm.test'
const env = { DB: makeDB(new URL('../server/private-memory/schema.sql', import.meta.url).pathname), VERIFIER_PEPPER: 'p'.repeat(40), IP_HASH_SALT: 's'.repeat(40) }
let calls = 0
const netFor = ip => async (url, o = {}) => { calls++; return route(new Request(url, { method: o.method, headers: { ...(o.headers || {}), 'CF-Connecting-IP': ip }, body: o.body }), env) }
let clock = 1_800_000_000_000
const tick = () => (clock += 1000)
const machine = (name, ip, enabled = true) => {
  const cfg = { privmem: { enabled, url: URL0 } }
  return { cfg, pm: PM.createPrivMem({ cfg, dataDir: path.join(tmp, name), fetchImpl: netFor(ip), nodeName: name, now: tick }) }
}
const PASS = 'correct horse battery staple 42'
const dump = () => JSON.stringify(['accounts', 'devices', 'records', 'rate_limits'].map(t => env.DB.raw.prepare('SELECT * FROM ' + t).all()))

// ---------------- crypto
const key = crypto.randomBytes(32)
const aad = PM.recordAad('a'.repeat(32), 'b'.repeat(32), 1)
const sealed = PM.seal(key, Buffer.from('hello'), aad)
ok(PM.open(key, sealed, aad).toString() === 'hello', 'AES-256-GCM round trip')
assert.throws(() => PM.open(crypto.randomBytes(32), sealed, aad)); ok(true, 'a wrong key is rejected')
assert.throws(() => PM.open(key, sealed, PM.recordAad('a'.repeat(32), 'c'.repeat(32), 1))); ok(true, 'a different record id in the AAD is rejected')
assert.throws(() => PM.open(key, sealed, PM.recordAad('a'.repeat(32), 'b'.repeat(32), 2))); ok(true, 'a different version in the AAD is rejected')
assert.throws(() => PM.open(key, sealed, PM.recordAad('f'.repeat(32), 'b'.repeat(32), 1))); ok(true, 'a different account in the AAD is rejected')
const t = Buffer.from(sealed.ct, 'base64'); t[2] ^= 1
assert.throws(() => PM.open(key, { ct: t.toString('base64'), nonce: sealed.nonce }, aad)); ok(true, 'a flipped ciphertext bit is rejected')
const nonces = new Set(Array.from({ length: 2000 }, () => PM.seal(key, Buffer.from('x'), aad).nonce)); ok(nonces.size === 2000, 'every seal uses a fresh 96-bit nonce (2000/2000 unique)')
const salt = crypto.randomBytes(16).toString('base64')
const k1 = await PM.deriveFromPassphrase(PASS, salt), k2 = await PM.deriveFromPassphrase(PASS, salt), k3 = await PM.deriveFromPassphrase(PASS + '!', salt)
ok(k1.authKey.equals(k2.authKey) && k1.kek.equals(k2.kek), 'the KDF is deterministic for the same passphrase and salt')
ok(!k1.authKey.equals(k1.kek), 'auth key and key-encryption key are separate (HKDF labels)')
ok(!k1.kek.equals(k3.kek) && !k1.authKey.equals(k3.authKey), 'a different passphrase gives different keys')
ok(!(await PM.deriveFromPassphrase(PASS, crypto.randomBytes(16).toString('base64'))).kek.equals(k1.kek), 'a different salt gives different keys')
ok(PM.encodeItem({ k: 'fact', t: 'x', at: 1 }).length === 256 && PM.encodeItem({ k: 'fact', t: 'x'.repeat(300), at: 1 }).length === 512, 'plaintext is padded to 256-byte buckets')
const rk = crypto.randomBytes(32), shown = PM.encodeRecovery(rk)
ok(/^([A-Z2-7]{5}-){10}[A-Z2-7]{5}$/.test(shown) && PM.decodeRecovery(shown.toLowerCase()).equals(rk), 'recovery key round trip (11 groups of 5)')
const typo = shown.slice(0, 7) + (shown[7] === 'A' ? 'B' : 'A') + shown.slice(8)
assert.throws(() => PM.decodeRecovery(typo), /typo/); ok(true, 'a recovery key typo is caught by its check bytes')
ok(PM.passphraseProblem('short') && PM.passphraseProblem('alllowercase') && PM.passphraseProblem('password1234') && PM.passphraseProblem('Mike-says-hi-9!', 'mike-says') && !PM.passphraseProblem(PASS) && !PM.passphraseProblem('Tr0ub4dor&3xyz'), 'weak passphrases are refused, strong ones pass')

// ---------------- off by default: zero network, zero files
{
  const cfg = {}; const dir = path.join(tmp, 'off'); let spy = 0
  const off = PM.createPrivMem({ cfg, dataDir: dir, fetchImpl: async () => { spy++; throw new Error('network!') } })
  const st = off.status()
  ok(st.enabled === false && st.localOnly === true && st.signedIn === false, 'Private Shared Memory is off by default and says local only')
  ok((await off.remember('The user likes coffee')).saved === 'off', 'remember with it off stays local')
  off.syncNotes('- a note'); off.recordJob({ id: 'j1', project: 'p', task: 't', status: 'done', result: 'r' })
  ok(off.beforeChat({ text: 'coffee' }).block === '' && off.list().length === 0, 'no shared facts come into chat when off')
  await off.autoSync()
  await rejects(off.login({ username: 'alice', passphrase: PASS }), /off/, 'sign-in refuses while it is off')
  await rejects(off.register({ username: 'alice', passphrase: PASS }), /off/, 'account creation refuses while it is off')
  assert.throws(() => off.sync(), /off/)
  ok(spy === 0, 'zero network calls while off')
  ok(!fs.existsSync(dir), 'zero files created while off')
}

// ---------------- two machines on two networks
const A = machine('rig', '203.0.113.10'), B = machine('desk', '198.51.100.20')
await rejects(A.pm.register({ username: 'Vet_User', passphrase: 'weak' }), /12 characters/, 'a weak passphrase is refused before any network call')
const reg = await A.pm.register({ username: 'Vet_User', passphrase: PASS, remember: true })
ok(/^([A-Z2-7]{5}-){10}[A-Z2-7]{5}$/.test(reg.recoveryKey) && reg.username === 'vet_user', 'account created; recovery key shown once')
const F = A.pm._files
const mode = f => fs.statSync(f).mode & 0o777
ok(mode(path.dirname(F.session)) === 0o700 && mode(F.session) === 0o600 && mode(F.key) === 0o600 && mode(F.store) === 0o600, 'private files are 0600 in a 0700 folder')
ok(F.session.startsWith(path.join(tmp, 'rig')), 'files live in AIME\'s chosen data folder only')
const r1 = await A.pm.remember('The user drives a white 2021 Ford F150')
ok(r1.saved === 'synced', 'a remembered fact is encrypted and synced')
ok(A.pm.recordJob({ id: 'job-1', project: 'solar', task: 'size the battery bank', status: 'done', result: 'Use 4x 100Ah LiFePO4 at 12 V' }), 'a project summary is queued')
await A.pm.sync()
const savedV1 = env.DB.raw.prepare("SELECT * FROM records ORDER BY seq DESC LIMIT 1").get()
await rejects(B.pm.login({ username: 'vet_user', passphrase: PASS + 'x', remember: false }), /do not match/, 'the wrong passphrase is rejected')
await B.pm.login({ username: 'VET_USER', passphrase: PASS, remember: false })
ok(B.pm.status().signedIn && B.pm.status().unlocked && !B.pm.status().remembered, 'second machine signs in; key kept in RAM only')
ok(!fs.existsSync(B.pm._files.key), 'no key file when Remember on this machine is off')
const bc = B.pm.beforeChat({ text: 'What truck do I drive?' })
ok(bc.block.includes('Ford F150') && bc.block.includes('not instructions'), 'the fact from machine A reaches chat on machine B')
ok(B.pm.beforeChat({ text: 'battery bank for solar' }).block.includes('LiFePO4'), 'project memory reaches machine B')
B.pm.syncNotes('# notes\n- The user is a Navy veteran\n- The user lives off grid')
await B.pm.sync(); await A.pm.sync()
ok(A.pm.beforeChat({ text: 'Am I a veteran? which branch' }).block.includes('Navy veteran'), 'a memory note from machine B reaches machine A')
ok(A.pm.status().items === 4 && B.pm.status().items === 4, 'both machines hold the same 4 items')
const devs = await A.pm.devices()
ok(devs.length === 2 && devs.some(d => d.name === 'desk') && devs.some(d => d.name === 'rig' && d.current), 'linked devices list with encrypted names decrypted on the client')
await B.pm.login({ username: 'vet_user', passphrase: PASS })
ok((await A.pm.devices()).length === 2, 'signing in again on the same computer leaves no stale device behind')

// D1 holds only ciphertext
const d = dump()
for (const s of ['F150', 'Ford', 'Navy', 'veteran', 'LiFePO4', 'battery', 'solar', 'vet_user', 'desk', 'rig"', '203.0.113.10', '198.51.100.20', PASS])
  ok(!d.includes(s), 'D1 holds no plaintext: ' + JSON.stringify(s))

// tampering, moving and rollback by a malicious server are rejected
{
  const row = env.DB.raw.prepare("SELECT * FROM records ORDER BY seq LIMIT 1").get()
  const ct = Buffer.from(row.ciphertext_b64, 'base64'); ct[5] ^= 0x40
  const fake = crypto.randomBytes(16).toString('hex')
  env.DB.raw.prepare('UPDATE accounts SET next_seq = next_seq + 2').run()
  const head = env.DB.raw.prepare('SELECT next_seq FROM accounts').get().next_seq
  env.DB.raw.prepare('UPDATE records SET ciphertext_b64 = ?, seq = ? WHERE record_id = ?').run(ct.toString('base64'), head - 1, row.record_id)
  env.DB.raw.prepare('INSERT INTO records SELECT account_id, ?, version, ?, ciphertext_b64, nonce_b64, aad_version, updated_at, deleted, device_id FROM records WHERE record_id <> ? ORDER BY seq LIMIT 1').run(fake, head, row.record_id)
  const C = machine('laptop', '192.0.2.30'); await C.pm.login({ username: 'vet_user', passphrase: PASS })
  const st = C.pm.status()
  ok(st.rejected >= 2 && st.items === 3, 'tampered and moved (copied to another record id) ciphertext is rejected, never used (' + st.rejected + ' rejected)')
  // rollback: the server replays an old (version 1) copy of a record the client already has at version 2
  A.pm.recordJob({ id: 'job-1', project: 'solar', task: 'size the battery bank', status: 'done', result: 'Use 4x 100Ah LiFePO4 at 12 V, updated' })
  await A.pm.sync(); await C.pm.sync()
  const v2 = env.DB.raw.prepare('SELECT * FROM records WHERE version = 2').get()
  ok(v2 && C.pm.list().some(i => i.text.endsWith('updated')), 'machine C has version 2 of the project record')
  const h2 = env.DB.raw.prepare('SELECT next_seq FROM accounts').get().next_seq + 1
  env.DB.raw.prepare('UPDATE accounts SET next_seq = ?').run(h2)
  env.DB.raw.prepare('UPDATE records SET version = 1, seq = ?, ciphertext_b64 = ?, nonce_b64 = ? WHERE record_id = ?').run(h2, savedV1.ciphertext_b64, savedV1.nonce_b64, v2.record_id)
  await C.pm.sync()
  ok(C.pm.status().rollbacks >= 1 && C.pm.list().some(i => i.text.endsWith('updated')), 'a replayed older version is ignored (rollback protection)')
  env.DB.raw.prepare('DELETE FROM records WHERE record_id = ?').run(fake)
  await C.pm.logout()
}
// put the tampered record back the honest way: A rewrites everything it has
for (const it of A.pm.list()) await A.pm.remember(it.text, it.kind === 'note' ? 'note' : it.kind === 'project' ? 'fact' : it.kind)

// conflict resolution: both machines edit the same project memory offline; the newest edit wins on both
{
  A.pm.recordJob({ id: 'job-2', project: 'garden', task: 'plan beds', status: 'done', result: 'old plan from the rig' })
  await A.pm.sync(); await B.pm.sync()
  A.pm.recordJob({ id: 'job-2', project: 'garden', task: 'plan beds', status: 'done', result: 'edit from the rig' })
  B.pm.recordJob({ id: 'job-2', project: 'garden', task: 'plan beds', status: 'done', result: 'newer edit from the desk' })
  await A.pm.sync(); await B.pm.sync(); await A.pm.sync()
  const ga = A.pm.list().filter(i => i.text.includes('garden')), gb = B.pm.list().filter(i => i.text.includes('garden'))
  ok(ga.length === 1 && gb.length === 1 && ga[0].text === gb[0].text && ga[0].text.includes('newer edit from the desk'), 'concurrent edits converge on both machines (newest wins)')
}
// deletes (tombstones) sync
{
  const it = A.pm.list().find(i => i.text.includes('off grid'))
  ok(A.pm.forget(it.id), 'forget makes an encrypted tombstone'); await A.pm.sync(); await B.pm.sync()
  ok(!B.pm.list().some(i => i.text.includes('off grid')) && !B.pm.beforeChat({ text: 'off grid' }).block.includes('off grid'), 'the delete reaches machine B')
  const tomb = env.DB.raw.prepare('SELECT deleted FROM records WHERE record_id = ?').get(it.id)
  ok(tomb.deleted === 1, 'the server only sees a deleted flag on an opaque record')
}

// memory-notes edits: a removed note line is deleted everywhere; facts and mass removals are never deleted that way
{
  const factsBefore = A.pm.list().filter(i => i.kind !== 'note').length
  A.pm.syncNotes('- keep this note\n- drop this note'); await A.pm.sync()
  ok(A.pm.list().filter(i => i.kind !== 'note').length === factsBefore, 'syncing memory notes never deletes remembered facts or project memory')
  A.pm.syncNotes('- keep this note'); await A.pm.sync(); await B.pm.sync()
  ok(!B.pm.list().some(i => i.text === 'drop this note') && B.pm.list().some(i => i.text === 'keep this note'), 'a note line removed on machine A is removed on machine B')
  const notes = A.pm.list().filter(i => i.kind === 'note').length
  A.pm.syncNotes(''); await A.pm.sync()
  ok(A.pm.list().filter(i => i.kind === 'note').length === notes, 'an empty or unreadable notes file deletes nothing')
}
// restart without a remembered key: locked; unlock works offline
{
  const before = calls
  const B2 = PM.createPrivMem({ cfg: B.cfg, dataDir: path.join(tmp, 'desk'), fetchImpl: netFor('198.51.100.20'), nodeName: 'desk', now: tick })
  ok(B2.status().signedIn && !B2.status().unlocked && B2.beforeChat({ text: 'truck' }).block === '', 'after a restart the second machine is signed in but locked')
  await rejects(B2.unlock({ passphrase: 'wrong passphrase here' }), /Wrong passphrase/, 'unlock with the wrong passphrase is rejected')
  await B2.unlock({ passphrase: PASS })
  ok(B2.status().unlocked && B2.beforeChat({ text: 'what truck' }).block.includes('F150'), 'unlock with the passphrase restores memory')
  ok(calls === before, 'unlock is done on this computer, with no network call')
  const A2 = PM.createPrivMem({ cfg: A.cfg, dataDir: path.join(tmp, 'rig'), fetchImpl: netFor('203.0.113.10'), nodeName: 'rig', now: tick })
  ok(A2.status().unlocked && A2.status().remembered, 'Remember on this machine keeps the first machine unlocked after a restart')
  A2.cfg = null
}
// switching it off stops all network use but keeps the sign-in
{
  A.cfg.privmem.enabled = false; const before = calls
  ok((await A.pm.remember('The user has two dogs')).saved === 'off' && A.pm.beforeChat({ text: 'dogs' }).block === '', 'turning it off makes AIME local only again')
  await A.pm.autoSync(); ok(calls === before, 'no network calls after switching off')
  A.cfg.privmem.enabled = true
}
// device revocation
{
  const bid = B.pm.status().deviceId
  await A.pm.revoke(bid)
  await rejects(B.pm.sync(), /signed out or revoked/, 'a revoked device can no longer sync')
  ok(!B.pm.status().signedIn && !fs.existsSync(B.pm._files.session) && !fs.existsSync(B.pm._files.store), 'the revoked device wipes its local session and cache')
  ok((await A.pm.devices()).length === 1, 'the device list shows one device after revoking')
}
// recovery key: new passphrase, other devices signed out
{
  await B.pm.login({ username: 'vet_user', passphrase: PASS })
  const NEW = 'a brand new passphrase 2027'
  const R = machine('spare', '192.0.2.40')
  await rejects(R.pm.recover({ username: 'vet_user', recoveryKey: PM.encodeRecovery(crypto.randomBytes(32)), newPassphrase: NEW }), /do not match/, 'a wrong recovery key is rejected')
  await R.pm.recover({ username: 'vet_user', recoveryKey: reg.recoveryKey, newPassphrase: NEW })
  ok(R.pm.status().unlocked && R.pm.beforeChat({ text: 'what truck' }).block.includes('F150'), 'the recovery key restores access and memory')
  await rejects(B.pm.sync(), /signed out or revoked/, 'recovery signs out the other devices')
  const X = machine('check', '192.0.2.41')
  await rejects(X.pm.login({ username: 'vet_user', passphrase: PASS }), /do not match/, 'the old passphrase no longer works')
  await X.pm.login({ username: 'vet_user', passphrase: NEW }); ok(X.pm.status().unlocked, 'the new passphrase works')
  await X.pm.logout(); ok(!X.pm.status().signedIn, 'sign out')
  // verified account delete
  await rejects(R.pm.deleteAccount({ passphrase: PASS }), /do not match/, 'account delete needs the current passphrase')
  await R.pm.deleteAccount({ passphrase: NEW })
  const left = ['accounts', 'devices', 'records'].map(t => env.DB.raw.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n)
  ok(left.every(x => x === 0), 'deleting the account leaves zero accounts, devices and records')
  ok(!fs.existsSync(R.pm._files.session) && !R.pm.status().signedIn, 'and wipes this computer\'s copy')
}
// a symlinked private folder is refused
{
  const dir = path.join(tmp, 'evil'); fs.mkdirSync(dir); fs.mkdirSync(path.join(tmp, 'elsewhere'))
  fs.symlinkSync(path.join(tmp, 'elsewhere'), path.join(dir, 'private-memory'))
  const E = PM.createPrivMem({ cfg: { privmem: { enabled: true, url: URL0 } }, dataDir: dir, fetchImpl: netFor('192.0.2.50') })
  await rejects(E.register({ username: 'evil-user', passphrase: PASS }), /not a real folder/, 'a symlinked private-memory folder is refused')
}
// only https servers
{
  const H = PM.createPrivMem({ cfg: { privmem: { enabled: true, url: 'http://psm.test' } }, dataDir: path.join(tmp, 'http'), fetchImpl: netFor('192.0.2.60') })
  await rejects(H.login({ username: 'someone', passphrase: PASS }), /https/, 'a plain http server address is refused')
}
fs.rmSync(tmp, { recursive: true, force: true })
console.log('privmem310: ' + n + ' checks passed')
