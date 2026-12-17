// aime-private-memory Worker tests (node --test). Runs the real Worker code against an in-memory SQLite D1 stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { route, cleanup, constantTimeEqual, b64len, KDF_PARAMS, LIMITS } from '../src/worker.js';
import { makeDB } from './d1mock.mjs';

const SCHEMA = new URL('../schema.sql', import.meta.url).pathname;
const env0 = () => ({ DB: makeDB(SCHEMA), VERIFIER_PEPPER: 'p'.repeat(40), IP_HASH_SALT: 's'.repeat(40) });
const b64 = n => crypto.randomBytes(n).toString('base64');
const hex = n => crypto.randomBytes(n).toString('hex');
const box = (n = 48) => ({ ct: b64(n), nonce: b64(12) });
async function call(env, method, path, body, { ip = '203.0.113.7', token, raw, headers = {}, base = 'https://psm.test' } = {}) {
  const h = { 'CF-Connecting-IP': ip, ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = 'Bearer ' + token;
  const r = await route(new Request(base + path, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }), env);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) {}
  return { s: r.status, j, h: r.headers };
}
function regBody(username, auth = b64(32), rec = b64(32)) {
  return { username, account_id: hex(16), kdf_salt_b64: b64(16), kdf_params: KDF_PARAMS, auth_key_b64: auth, recovery_auth_b64: rec,
    wrapped_dek_pass: box(48), wrapped_dek_recovery: box(48), device_label: box(30) };
}
const rec = (id = hex(16), version = 1, n = 300) => ({ record_id: id, version, ciphertext_b64: b64(n), nonce_b64: b64(12), aad_version: 1, deleted: false });

test('health is public and has security headers, no CORS', async () => {
  const r = await call(env0(), 'GET', '/v1/health');
  assert.equal(r.s, 200); assert.equal(r.j.kdf_params, KDF_PARAMS); assert.equal(r.j.zero_knowledge, true);
  assert.equal(r.h.get('x-content-type-options'), 'nosniff'); assert.equal(r.h.get('cache-control'), 'no-store'); assert.equal(r.h.get('access-control-allow-origin'), null);
});
test('plain HTTP, unknown paths, wrong methods and query strings are refused', async () => {
  const env = env0();
  assert.equal((await call(env, 'GET', '/v1/health', undefined, { base: 'http://psm.test' })).s, 403);
  assert.equal((await call(env, 'GET', '/v1/nope')).s, 404);
  assert.equal((await call(env, 'GET', '/v1/sync')).s, 405);
  assert.equal((await call(env, 'POST', '/v1/salt?x=1', { username: 'abc' })).s, 400);
});
test('missing server secrets fail closed', async () => {
  const env = env0(); delete env.VERIFIER_PEPPER;
  assert.equal((await call(env, 'POST', '/v1/salt', { username: 'abc' })).s, 503);
});
test('strict schema: unknown fields, prototype pollution, bad base64, non-JSON and oversized bodies', async () => {
  const env = env0();
  assert.equal((await call(env, 'POST', '/v1/salt', { username: 'abc', extra: 1 })).s, 400);
  assert.equal((await call(env, 'POST', '/v1/salt', undefined, { raw: '{"__proto__":{"x":1},"username":"abc"}', headers: { 'content-type': 'application/json' } })).s, 400);
  assert.equal((await call(env, 'POST', '/v1/salt', undefined, { raw: 'username=abc', headers: { 'content-type': 'text/plain' } })).s, 415);
  assert.equal((await call(env, 'POST', '/v1/salt', { username: "a'; DROP TABLE accounts;--" })).s, 400);
  const b = regBody('alice'); b.auth_key_b64 = 'not base64!!';
  assert.equal((await call(env, 'POST', '/v1/register', b)).s, 400);
  const big = '{"username":"abc","pad":"' + 'A'.repeat(LIMITS.bodyBytes) + '"}';
  assert.equal((await call(env, 'POST', '/v1/salt', undefined, { raw: big, headers: { 'content-type': 'application/json' } })).s, 413);
  const weak = regBody('alice'); weak.kdf_params = 'pbkdf2:1';
  assert.equal((await call(env, 'POST', '/v1/register', weak)).s, 400);
});
test('register, salt, login; unknown users look the same; no plaintext username or address in D1', async () => {
  const env = env0(); const auth = b64(32);
  const b = regBody('alice.smith', auth);
  const r = await call(env, 'POST', '/v1/register', b);
  assert.equal(r.s, 201); assert.equal(r.j.account_id, b.account_id); assert.match(r.j.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await call(env, 'POST', '/v1/register', regBody('alice.smith'), { ip: '198.51.100.9' })).s, 409);
  const s1 = await call(env, 'POST', '/v1/salt', { username: 'alice.smith' }); assert.equal(s1.j.kdf_salt_b64, b.kdf_salt_b64);
  const s2 = await call(env, 'POST', '/v1/salt', { username: 'nobody-here' }); const s3 = await call(env, 'POST', '/v1/salt', { username: 'nobody-here' });
  assert.equal(b64len(s2.j.kdf_salt_b64), 16); assert.equal(s2.j.kdf_salt_b64, s3.j.kdf_salt_b64); assert.deepEqual(Object.keys(s2.j), Object.keys(s1.j));
  const bad = await call(env, 'POST', '/v1/login', { username: 'alice.smith', method: 'passphrase', proof_b64: b64(32) });
  const none = await call(env, 'POST', '/v1/login', { username: 'nobody-here', method: 'passphrase', proof_b64: b64(32) });
  assert.equal(bad.s, 401); assert.equal(none.s, 401); assert.deepEqual(bad.j, none.j);
  const ok = await call(env, 'POST', '/v1/login', { username: 'alice.smith', method: 'passphrase', proof_b64: auth });
  assert.equal(ok.s, 200); assert.deepEqual(ok.j.wrapped_dek, b.wrapped_dek_pass); assert.notEqual(ok.j.device_id, r.j.device_id);
  const dump = JSON.stringify([...env.DB.raw.prepare('SELECT * FROM accounts').all(), ...env.DB.raw.prepare('SELECT * FROM devices').all(), ...env.DB.raw.prepare('SELECT * FROM rate_limits').all()]);
  for (const s of ['alice', 'smith', '203.0.113.7', auth, ok.j.token, r.j.token]) assert.ok(!dump.includes(s), 'D1 must not contain ' + s.slice(0, 12));
});
test('recovery proof works, and passphrase and recovery proofs are not interchangeable', async () => {
  const env = env0(); const auth = b64(32), recov = b64(32);
  await call(env, 'POST', '/v1/register', regBody('bob', auth, recov));
  assert.equal((await call(env, 'POST', '/v1/login', { username: 'bob', method: 'recovery', proof_b64: auth })).s, 401);
  const r = await call(env, 'POST', '/v1/login', { username: 'bob', method: 'recovery', proof_b64: recov });
  assert.equal(r.s, 200); assert.ok(r.j.wrapped_dek.ct);
});
test('account lockout after 5 wrong proofs, even for the right passphrase', async () => {
  const env = env0(); const auth = b64(32);
  await call(env, 'POST', '/v1/register', regBody('carol', auth));
  for (let i = 0; i < 5; i++) assert.equal((await call(env, 'POST', '/v1/login', { username: 'carol', method: 'passphrase', proof_b64: b64(32) }, { ip: '198.51.100.' + (10 + i) })).s, 401);
  const r = await call(env, 'POST', '/v1/login', { username: 'carol', method: 'passphrase', proof_b64: auth }, { ip: '192.0.2.50' });
  assert.equal(r.s, 423); assert.ok(Number(r.h.get('retry-after')) > 0);
});
test('per-address login and register rate limits', async () => {
  const env = env0();
  let last; for (let i = 0; i < 31; i++) last = await call(env, 'POST', '/v1/login', { username: 'nobody' + i, method: 'passphrase', proof_b64: b64(32) }, { ip: '198.51.100.77' });
  assert.equal(last.s, 429);
  for (let i = 0; i < 5; i++) assert.equal((await call(env, 'POST', '/v1/register', regBody('reg' + i), { ip: '198.51.100.88' })).s, 201);
  assert.equal((await call(env, 'POST', '/v1/register', regBody('reg9'), { ip: '198.51.100.88' })).s, 429);
  // IPv6: rotating inside one /64 does not reset the limit
  for (let i = 0; i < 5; i++) await call(env, 'POST', '/v1/register', regBody('v6r' + i), { ip: '2001:db8:1:2::' + (i + 1).toString(16) });
  assert.equal((await call(env, 'POST', '/v1/register', regBody('v6r9'), { ip: '2001:db8:1:2:ffff::9' })).s, 429);
});
test('sessions: bad tokens, device list, label, revoke, logout', async () => {
  const env = env0(); const auth = b64(32);
  const a = await call(env, 'POST', '/v1/register', regBody('dave', auth));
  const b = await call(env, 'POST', '/v1/login', { username: 'dave', method: 'passphrase', proof_b64: auth });
  assert.equal((await call(env, 'GET', '/v1/devices', undefined, { token: 'x'.repeat(43) })).s, 401);
  assert.equal((await call(env, 'GET', '/v1/devices', undefined, { headers: { authorization: 'Basic abc' } })).s, 401);
  const lab = box(30);
  assert.equal((await call(env, 'POST', '/v1/devices', { action: 'label', label: lab }, { token: b.j.token })).s, 200);
  const l = await call(env, 'GET', '/v1/devices', undefined, { token: a.j.token });
  assert.equal(l.j.devices.length, 2); assert.deepEqual(l.j.devices.find(d => d.device_id === b.j.device_id).label, lab);
  assert.equal(l.j.devices.find(d => d.current).device_id, a.j.device_id);
  assert.equal((await call(env, 'POST', '/v1/devices', { action: 'revoke', device_id: b.j.device_id }, { token: a.j.token })).s, 200);
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0 }, { token: b.j.token })).s, 401, 'revoked device is locked out');
  // another account cannot revoke this account's device
  const e = await call(env, 'POST', '/v1/register', regBody('eve'), { ip: '198.51.100.3' });
  assert.equal((await call(env, 'POST', '/v1/devices', { action: 'revoke', device_id: a.j.device_id }, { token: e.j.token })).s, 404);
  assert.equal((await call(env, 'POST', '/v1/logout', {}, { token: a.j.token })).s, 200);
  assert.equal((await call(env, 'GET', '/v1/devices', undefined, { token: a.j.token })).s, 401);
});
test('device cap of 10', async () => {
  const env = env0(); const auth = b64(32);
  await call(env, 'POST', '/v1/register', regBody('frank', auth));
  for (let i = 0; i < 9; i++) assert.equal((await call(env, 'POST', '/v1/login', { username: 'frank', method: 'passphrase', proof_b64: auth }, { ip: '198.51.100.' + i })).s, 200);
  assert.equal((await call(env, 'POST', '/v1/login', { username: 'frank', method: 'passphrase', proof_b64: auth }, { ip: '198.51.100.99' })).s, 409);
});
test('delta sync: monotonic seq, versions, conflicts, isolation between accounts', async () => {
  const env = env0(); const auth = b64(32);
  const a = await call(env, 'POST', '/v1/register', regBody('gina', auth));
  const b = await call(env, 'POST', '/v1/login', { username: 'gina', method: 'passphrase', proof_b64: auth });
  const r1 = rec(), r2 = rec();
  const p1 = await call(env, 'POST', '/v1/sync', { since: 0, push: [r1, r2] }, { token: a.j.token });
  assert.equal(p1.s, 200); assert.equal(p1.j.accepted.length, 2); assert.deepEqual(p1.j.accepted.map(x => x.seq), [1, 2]);
  const pull = await call(env, 'POST', '/v1/sync', { since: 0 }, { token: b.j.token });
  assert.equal(pull.j.records.length, 2); assert.equal(pull.j.next_since, 2); assert.equal(pull.j.records[0].ciphertext_b64, r1.ciphertext_b64);
  assert.equal(pull.j.records[0].device_id, a.j.device_id);
  const stale = rec(r1.record_id, 1);
  const c = await call(env, 'POST', '/v1/sync', { since: 2, push: [stale] }, { token: b.j.token });
  assert.equal(c.j.accepted.length, 0); assert.equal(c.j.conflicts.length, 1); assert.equal(c.j.conflicts[0].nonce_b64, r1.nonce_b64);
  const upd = rec(r1.record_id, 2);
  const u = await call(env, 'POST', '/v1/sync', { since: 2, push: [upd] }, { token: b.j.token });
  assert.equal(u.j.accepted[0].seq, 3); assert.equal(u.j.records.length, 1);
  const d = await call(env, 'POST', '/v1/sync', { since: 2 }, { token: a.j.token });
  assert.equal(d.j.records.length, 1); assert.equal(d.j.records[0].version, 2);
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: [r1, r1] }, { token: a.j.token })).s, 400);
  const o = await call(env, 'POST', '/v1/register', regBody('other'), { ip: '198.51.100.4' });
  const op = await call(env, 'POST', '/v1/sync', { since: 0 }, { token: o.j.token });
  assert.equal(op.j.records.length, 0, 'another account sees nothing');
  const steal = await call(env, 'POST', '/v1/sync', { since: 0, push: [rec(r2.record_id, 9)] }, { token: o.j.token });
  assert.equal(steal.j.accepted.length, 1);
  const still = await call(env, 'POST', '/v1/sync', { since: 0 }, { token: a.j.token });
  assert.equal(still.j.records.find(x => x.record_id === r2.record_id).version, 1, 'same record id in another account does not touch this one');
  const page = await call(env, 'POST', '/v1/sync', { since: 0, limit: 1 }, { token: a.j.token });
  assert.equal(page.j.records.length, 1); assert.equal(page.j.has_more, true);
});
test('record and request size caps, push batch cap, quota', async () => {
  const env = env0(); const a = await call(env, 'POST', '/v1/register', regBody('hank'));
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: [rec(hex(16), 1, 17000)] }, { token: a.j.token })).s, 413);
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: Array.from({ length: 101 }, () => rec()) }, { token: a.j.token })).s, 400);
  const bad = rec(); bad.aad_version = 2;
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: [bad] }, { token: a.j.token })).s, 400);
  const bad2 = rec(); bad2.extra = 'x';
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: [bad2] }, { token: a.j.token })).s, 400);
  env.DB.raw.prepare('UPDATE accounts SET bytes_used = ?, record_count = ?').run(LIMITS.accountBytes - 100, 10);
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: [rec()] }, { token: a.j.token })).s, 413);
  env.DB.raw.prepare('UPDATE accounts SET bytes_used = 0, record_count = ?').run(LIMITS.accountRecords);
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0, push: [rec()] }, { token: a.j.token })).s, 413);
});
test('verified account delete removes everything; change passphrase', async () => {
  const env = env0(); const auth = b64(32);
  const a = await call(env, 'POST', '/v1/register', regBody('ivy', auth));
  await call(env, 'POST', '/v1/login', { username: 'ivy', method: 'passphrase', proof_b64: auth });
  await call(env, 'POST', '/v1/sync', { since: 0, push: [rec(), rec()] }, { token: a.j.token });
  const nauth = b64(32), nw = box(48);
  assert.equal((await call(env, 'POST', '/v1/account', { action: 'change_passphrase', method: 'passphrase', proof_b64: b64(32), new_kdf_salt_b64: b64(16), new_auth_key_b64: nauth, new_wrapped_dek_pass: nw, revoke_other_devices: false }, { token: a.j.token })).s, 401);
  assert.equal((await call(env, 'POST', '/v1/account', { action: 'change_passphrase', method: 'passphrase', proof_b64: auth, new_kdf_salt_b64: b64(16), new_auth_key_b64: nauth, new_wrapped_dek_pass: nw, revoke_other_devices: true }, { token: a.j.token })).s, 200);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM devices').get().n, 1, 'other devices revoked');
  assert.equal((await call(env, 'POST', '/v1/login', { username: 'ivy', method: 'passphrase', proof_b64: auth })).s, 401);
  assert.equal((await call(env, 'POST', '/v1/account', { action: 'delete', method: 'passphrase', proof_b64: b64(32) }, { token: a.j.token })).s, 401);
  assert.equal((await call(env, 'POST', '/v1/account', { action: 'delete', method: 'passphrase', proof_b64: nauth }, { token: a.j.token })).s, 200);
  for (const t of ['accounts', 'devices', 'records']) assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n, 0, t + ' empty');
});
test('test mode needs the real token; cleanup drops expired sessions', async () => {
  const env = env0(); env.TEST_MODE_TOKEN = 't'.repeat(40);
  assert.equal((await call(env, 'POST', '/v1/salt', { username: 'abc' }, { headers: { 'X-PSM-Test-Token': 'forged', 'X-PSM-Test-IP': '1.2.3.4' } })).s, 403);
  assert.equal((await call(env, 'POST', '/v1/salt', { username: 'abc' }, { headers: { 'X-PSM-Test-Token': 't'.repeat(40), 'X-PSM-Test-IP': '1.2.3.4' } })).s, 200);
  const a = await call(env, 'POST', '/v1/register', regBody('jill'));
  env.DB.raw.prepare('UPDATE devices SET expires_at = 1').run();
  assert.equal((await call(env, 'POST', '/v1/sync', { since: 0 }, { token: a.j.token })).s, 401);
  await call(env, 'POST', '/v1/register', regBody('kim'), { ip: '198.51.100.5' });
  env.DB.raw.prepare('UPDATE devices SET expires_at = 1').run();
  await cleanup(env);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM devices').get().n, 0);
});
test('constant-time compare', () => {
  assert.ok(constantTimeEqual('abc', 'abc')); assert.ok(!constantTimeEqual('abc', 'abd')); assert.ok(!constantTimeEqual('abc', 'abcd')); assert.ok(!constantTimeEqual('', 'a'));
});
