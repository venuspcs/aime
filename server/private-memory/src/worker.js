// AIME Private Shared Memory - zero-knowledge, end-to-end encrypted memory sync between one person's own AIME machines.
// Cloudflare Worker + D1. The server only ever sees: keyed hashes, random ids, opaque AES-256-GCM ciphertext and counters.
// Secrets (never in source): VERIFIER_PEPPER (>= 32 chars), IP_HASH_SALT (>= 32 chars), optional TEST_MODE_TOKEN (live E2E only, deleted after).
// Logging: none. No console output, no request bodies, no addresses. Workers observability is disabled in the deploy metadata.

export const VERSION = '1.0.0';
export const KDF_PARAMS = 'scrypt:N=131072,r=8,p=1;hkdf-sha256;v1';
export const AAD_VERSION = 1;
export const LIMITS = {
  bodyBytes: 1_200_000,            // whole request
  recordCtB64: 22_000,             // one encrypted record (about 16 KB of plaintext)
  pushRecords: 100,                // records per /v1/sync push
  pullPage: 500,                   // records per /v1/sync pull page
  accountBytes: 8 * 1024 * 1024,   // ciphertext per account
  accountRecords: 5000,
  devices: 10,
  sessionDays: 60,
};
const RATE = {
  saltHour: 120,          // per address hash
  registerHour: 5, registerDay: 20, registerGlobalHour: 300,
  loginIpHour: 30,        // per address hash, failed or not
  failWindow: 900, failLimit: 5,   // per account: 5 failed proofs in 15 min -> locked until the window ends
  syncMinute: 120,        // per device
};
const enc = new TextEncoder();
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const HEX32 = /^[0-9a-f]{32}$/;
const USER = /^[a-z0-9][a-z0-9._-]{2,31}$/;

class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || {}; } }
class ConfigError extends Error {}

// ---------------------------------------------------------------- crypto helpers
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
function randHex(n) { return hex(crypto.getRandomValues(new Uint8Array(n))); }
function b64url(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function b64len(s) { if (typeof s !== 'string' || !B64.test(s) || s.length % 4 !== 0) return -1; return (s.length / 4) * 3 - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0); }
function secret(env, name) {
  const v = env[name];
  if (!v || typeof v !== 'string' || v.length < 32) throw new ConfigError(name + ' missing');
  return v;
}
async function hmacHex(keyStr, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function sha256Hex(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
/** Constant-time compare of two strings (time depends only on the longer length). */
export function constantTimeEqual(a, b) {
  a = String(a); b = String(b);
  const n = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
export const userHash = (env, username) => hmacHex(secret(env, 'VERIFIER_PEPPER'), 'user|' + username);
export const verifierFor = (env, serverSalt, kind, proofB64) => hmacHex(secret(env, 'VERIFIER_PEPPER'), 'verifier|' + kind + '|' + serverSalt + '|' + proofB64);
async function fakeSalt(env, username) {
  const h = await hmacHex(secret(env, 'VERIFIER_PEPPER'), 'fake-salt|' + username);
  const bytes = new Uint8Array(16); for (let i = 0; i < 16; i++) bytes[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s);
}

// ---------------------------------------------------------------- client address (hashed, never stored raw)
function parseIPv4(s) { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s || ''); if (!m) return null; const o = m.slice(1).map(Number); return o.every(x => x <= 255) ? o : null; }
export async function addressHash(env, ip) {
  ip = String(ip || '').trim().toLowerCase();
  let key;
  if (parseIPv4(ip)) key = 'v4|' + ip;
  else if (/^[0-9a-f:]+$/.test(ip) && ip.includes(':')) {
    // one person usually holds a whole /64: limit on the /64 so address rotation does not dodge the limits
    const [head, tail] = ip.split('::');
    const h = head ? head.split(':') : []; const t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
    const full = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
    key = 'v6|' + full.slice(0, 4).map(x => parseInt(x || '0', 16).toString(16)).join(':');
  } else key = 'unknown';
  return hmacHex(secret(env, 'IP_HASH_SALT'), 'addr|' + key);
}
function clientAddress(request, test) {
  if (test) {
    const sim = (request.headers.get('X-PSM-Test-IP') || '').trim();
    if (!parseIPv4(sim)) throw new HttpError(400, 'bad_test_ip');
    return sim;
  }
  return (request.headers.get('CF-Connecting-IP') || '').trim();
}
async function isTestMode(request, env) {
  const got = request.headers.get('X-PSM-Test-Token');
  if (got === null) return false;
  const tok = env.TEST_MODE_TOKEN;
  if (!tok || typeof tok !== 'string' || tok.length < 32 || !constantTimeEqual(await sha256Hex(tok), await sha256Hex(got))) throw new HttpError(403, 'forbidden');
  return true;
}

// ---------------------------------------------------------------- HTTP helpers
const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store',
};
function json(obj, status = 200, extra = {}) { return new Response(JSON.stringify(obj), { status, headers: { ...BASE_HEADERS, ...extra } }); }

async function readJson(request) {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('application/json')) throw new HttpError(415, 'json_required');
  const cl = request.headers.get('content-length');
  if (cl !== null && (!/^\d{1,9}$/.test(cl) || Number(cl) > LIMITS.bodyBytes)) throw new HttpError(413, 'payload_too_large');
  if (!request.body) throw new HttpError(400, 'empty_body');
  const reader = request.body.getReader(); const chunks = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITS.bodyBytes) { try { await reader.cancel(); } catch (_) { /* ignore */ } throw new HttpError(413, 'payload_too_large'); }
    chunks.push(value);
  }
  const all = new Uint8Array(total); let off = 0; for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(all); } catch (_) { throw new HttpError(400, 'invalid_utf8'); }
  let v; try { v = JSON.parse(text); } catch (_) { throw new HttpError(400, 'invalid_json'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'invalid_json');
  return v;
}

// ---------------------------------------------------------------- strict schema validation
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function shape(obj, required, optional = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new HttpError(400, 'invalid_body');
  const allowed = new Set([...required, ...optional]);
  for (const k of Object.keys(obj)) if (BAD_KEYS.has(k) || !allowed.has(k)) throw new HttpError(400, 'unexpected_field');
  for (const k of required) if (!(k in obj)) throw new HttpError(400, 'missing_field');
  return obj;
}
function username(v) { if (typeof v !== 'string' || !USER.test(v)) throw new HttpError(400, 'bad_username'); return v; }
function hex32(v, code) { if (typeof v !== 'string' || !HEX32.test(v)) throw new HttpError(400, code); return v; }
function bytesB64(v, n, code) { if (b64len(v) !== n) throw new HttpError(400, code); return v; }
function sealed(v, code, maxB64 = 512) {
  shape(v, ['ct', 'nonce']);
  const n = b64len(v.ct);
  if (n < 17 || v.ct.length > maxB64) throw new HttpError(400, code);
  bytesB64(v.nonce, 12, code);
  return { ct: v.ct, nonce: v.nonce };
}
function int(v, lo, hi, code) { if (!Number.isSafeInteger(v) || v < lo || v > hi) throw new HttpError(400, code); return v; }

// ---------------------------------------------------------------- rate limits (D1 counters keyed by hashes)
async function edgeLimit(env, key) {
  if (!env.RL || typeof env.RL.limit !== 'function') return true;
  try { const r = await env.RL.limit({ key }); return !!(r && r.success); } catch (_) { return true; }
}
async function bump(env, key, windowSec, limit, now) {
  const ws = now - (now % windowSec);
  const row = await env.DB.prepare('INSERT INTO rate_limits (bucket_key, window_start, count) VALUES (?1, ?2, 1) ' +
    'ON CONFLICT(bucket_key, window_start) DO UPDATE SET count = count + 1 RETURNING count').bind(key, ws).first();
  if (row.count > limit) throw new HttpError(429, 'rate_limited', { retry: ws + windowSec - now });
}
async function peek(env, key, windowSec, now) {
  const ws = now - (now % windowSec);
  const row = await env.DB.prepare('SELECT count FROM rate_limits WHERE bucket_key = ?1 AND window_start = ?2').bind(key, ws).first();
  return { count: row ? row.count : 0, retry: ws + windowSec - now };
}
function failWindow(test) { return test ? 20 : RATE.failWindow; }
async function assertNotLocked(env, accountId, now, test) {
  const p = await peek(env, 'fail:' + accountId, failWindow(test), now);
  if (p.count >= RATE.failLimit) throw new HttpError(423, 'account_locked', { retry: p.retry });
}
async function recordFailure(env, accountId, now, test) {
  const ws = now - (now % failWindow(test));
  await env.DB.prepare('INSERT INTO rate_limits (bucket_key, window_start, count) VALUES (?1, ?2, 1) ' +
    'ON CONFLICT(bucket_key, window_start) DO UPDATE SET count = count + 1').bind('fail:' + accountId, ws).run();
}

/** Checks a passphrase or recovery proof for an account. Always does the same HMAC work, counts failures, honours the lockout. */
async function checkProof(env, acct, method, proofB64, now, test) {
  if (method !== 'passphrase' && method !== 'recovery') throw new HttpError(400, 'bad_method');
  bytesB64(proofB64, 32, 'bad_proof');
  await assertNotLocked(env, acct.account_id, now, test);
  const got = await verifierFor(env, acct.server_salt, method, proofB64);
  const want = method === 'passphrase' ? acct.verifier : acct.rec_verifier;
  if (!constantTimeEqual(got, want)) {
    await recordFailure(env, acct.account_id, now, test);
    throw new HttpError(401, 'invalid_credentials');
  }
}

// ---------------------------------------------------------------- sessions
async function newSession(env, accountId, label, now) {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = b64url(tokenBytes);
  const deviceId = randHex(16);
  const exp = now + LIMITS.sessionDays * 86400;
  await env.DB.prepare('INSERT INTO devices (device_id, account_id, token_hash, label_json, created_at, last_seen, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)')
    .bind(deviceId, accountId, await sha256Hex(token), JSON.stringify(label), now, exp).run();
  return { device_id: deviceId, token, expires_at: exp };
}
async function session(request, env, now) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(h);
  if (!m) throw new HttpError(401, 'unauthorized');
  const th = await sha256Hex(m[1]);
  const d = await env.DB.prepare('SELECT device_id, account_id, token_hash, last_seen, expires_at FROM devices WHERE token_hash = ?1').bind(th).first();
  if (!d || !constantTimeEqual(d.token_hash, th)) throw new HttpError(401, 'unauthorized');
  if (d.expires_at <= now) { await env.DB.prepare('DELETE FROM devices WHERE device_id = ?1').bind(d.device_id).run(); throw new HttpError(401, 'session_expired'); }
  if (now - d.last_seen > 3600) {
    await env.DB.prepare('UPDATE devices SET last_seen = ?2, expires_at = ?3 WHERE device_id = ?1').bind(d.device_id, now, now + LIMITS.sessionDays * 86400).run();
  }
  const acct = await env.DB.prepare('SELECT * FROM accounts WHERE account_id = ?1').bind(d.account_id).first();
  if (!acct) throw new HttpError(401, 'unauthorized');
  return { device: d, acct };
}

// ---------------------------------------------------------------- handlers
async function health() {
  return json({ ok: true, service: 'aime-private-memory', version: VERSION, kdf_params: KDF_PARAMS, aad_version: AAD_VERSION,
    limits: { record_ct_b64: LIMITS.recordCtB64, push_records: LIMITS.pushRecords, pull_page: LIMITS.pullPage, account_bytes: LIMITS.accountBytes, account_records: LIMITS.accountRecords, devices: LIMITS.devices },
    zero_knowledge: true });
}

async function salt(body, env, ctx) {
  shape(body, ['username']);
  const u = username(body.username);
  await bump(env, 'salt:' + ctx.addr, 3600, RATE.saltHour, ctx.now);
  const acct = await env.DB.prepare('SELECT kdf_salt_b64, kdf_params FROM accounts WHERE user_hash = ?1').bind(await userHash(env, u)).first();
  // unknown names get a stable fake salt, so this endpoint does not tell anyone which names exist
  return json({ kdf_salt_b64: acct ? acct.kdf_salt_b64 : await fakeSalt(env, u), kdf_params: acct ? acct.kdf_params : KDF_PARAMS });
}

async function register(body, env, ctx) {
  shape(body, ['username', 'account_id', 'kdf_salt_b64', 'kdf_params', 'auth_key_b64', 'recovery_auth_b64', 'wrapped_dek_pass', 'wrapped_dek_recovery', 'device_label']);
  const u = username(body.username);
  const accountId = hex32(body.account_id, 'bad_account_id');
  bytesB64(body.kdf_salt_b64, 16, 'bad_salt');
  if (body.kdf_params !== KDF_PARAMS) throw new HttpError(400, 'bad_kdf_params');
  bytesB64(body.auth_key_b64, 32, 'bad_proof'); bytesB64(body.recovery_auth_b64, 32, 'bad_proof');
  if (body.auth_key_b64 === body.recovery_auth_b64) throw new HttpError(400, 'bad_proof');
  const wp = sealed(body.wrapped_dek_pass, 'bad_wrapped_key', 128), wr = sealed(body.wrapped_dek_recovery, 'bad_wrapped_key', 128), lab = sealed(body.device_label, 'bad_label', 400);
  await bump(env, 'reg:h:' + ctx.addr, 3600, RATE.registerHour, ctx.now);
  await bump(env, 'reg:d:' + ctx.addr, 86400, RATE.registerDay, ctx.now);
  await bump(env, 'reg:global', 3600, RATE.registerGlobalHour, ctx.now);
  const uh = await userHash(env, u);
  const serverSalt = randHex(16);
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32)), token = b64url(tokenBytes), deviceId = randHex(16), exp = ctx.now + LIMITS.sessionDays * 86400;
  try {
    await env.DB.batch([env.DB.prepare('INSERT INTO accounts (account_id, user_hash, kdf_salt_b64, kdf_params, server_salt, verifier, rec_verifier, wrapped_dek_pass, wrapped_dek_recovery, next_seq, bytes_used, record_count, created_at) ' +
      'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, 0, 0, ?10)')
      .bind(accountId, uh, body.kdf_salt_b64, KDF_PARAMS, serverSalt, await verifierFor(env, serverSalt, 'passphrase', body.auth_key_b64),
        await verifierFor(env, serverSalt, 'recovery', body.recovery_auth_b64), JSON.stringify(wp), JSON.stringify(wr), ctx.now),
      // the first device session is created in the same transaction, so an account never exists without its device
      env.DB.prepare('INSERT INTO devices (device_id, account_id, token_hash, label_json, created_at, last_seen, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)')
        .bind(deviceId, accountId, await sha256Hex(token), JSON.stringify(lab), ctx.now, exp)]);
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e && e.message))) throw new HttpError(409, 'username_taken');
    throw e;
  }
  return json({ account_id: accountId, device_id: deviceId, token, expires_at: exp }, 201);
}

async function login(body, env, ctx) {
  shape(body, ['username', 'method', 'proof_b64'], ['device_label']);
  const u = username(body.username);
  const lab = body.device_label === undefined ? null : sealed(body.device_label, 'bad_label', 400);
  if (body.method !== 'passphrase' && body.method !== 'recovery') throw new HttpError(400, 'bad_method');
  bytesB64(body.proof_b64, 32, 'bad_proof');
  await bump(env, 'login:' + ctx.addr, 3600, RATE.loginIpHour, ctx.now);
  const acct = await env.DB.prepare('SELECT * FROM accounts WHERE user_hash = ?1').bind(await userHash(env, u)).first();
  if (!acct) {   // same D1 read and HMAC work as a real account, so timing does not reveal which usernames exist
    await peek(env, 'fail:' + randHex(16), failWindow(ctx.test), ctx.now);
    await verifierFor(env, randHex(16), body.method, body.proof_b64);
    throw new HttpError(401, 'invalid_credentials');
  }
  await checkProof(env, acct, body.method, body.proof_b64, ctx.now, ctx.test);
  const live = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE account_id = ?1 AND expires_at > ?2').bind(acct.account_id, ctx.now).first();
  if (live.n >= LIMITS.devices) throw new HttpError(409, 'too_many_devices');
  const s = await newSession(env, acct.account_id, lab, ctx.now);
  return json({ account_id: acct.account_id, ...s, kdf_salt_b64: acct.kdf_salt_b64, kdf_params: acct.kdf_params,
    wrapped_dek: JSON.parse(body.method === 'passphrase' ? acct.wrapped_dek_pass : acct.wrapped_dek_recovery) });
}

async function logout(request, env, ctx) {
  const { device } = await session(request, env, ctx.now);
  await env.DB.prepare('DELETE FROM devices WHERE device_id = ?1').bind(device.device_id).run();
  return json({ ok: true });
}

async function devices(request, env, ctx) {
  const { device, acct } = await session(request, env, ctx.now);
  if (request.method === 'GET') {
    const rows = await env.DB.prepare('SELECT device_id, label_json, created_at, last_seen, expires_at FROM devices WHERE account_id = ?1 AND expires_at > ?2 ORDER BY created_at').bind(acct.account_id, ctx.now).all();
    return json({ devices: rows.results.map(r => ({ device_id: r.device_id, label: JSON.parse(r.label_json), created_at: r.created_at, last_seen: r.last_seen, current: r.device_id === device.device_id })) });
  }
  const body = await readJson(request);
  if (body.action === 'label') {
    shape(body, ['action', 'label']);
    const lab = sealed(body.label, 'bad_label', 400);
    await env.DB.prepare('UPDATE devices SET label_json = ?2 WHERE device_id = ?1').bind(device.device_id, JSON.stringify(lab)).run();
    return json({ ok: true });
  }
  shape(body, ['action', 'device_id']);
  if (body.action !== 'revoke') throw new HttpError(400, 'bad_action');
  const id = hex32(body.device_id, 'bad_device_id');
  const r = await env.DB.prepare('DELETE FROM devices WHERE device_id = ?1 AND account_id = ?2').bind(id, acct.account_id).run();
  if (!r.meta || !r.meta.changes) throw new HttpError(404, 'no_such_device');
  return json({ ok: true, revoked: id, self: id === device.device_id });
}

function validRecord(r) {
  shape(r, ['record_id', 'version', 'ciphertext_b64', 'nonce_b64', 'aad_version', 'deleted']);
  hex32(r.record_id, 'bad_record_id');
  int(r.version, 1, 2 ** 31 - 1, 'bad_version');
  if (typeof r.ciphertext_b64 !== 'string' || r.ciphertext_b64.length > LIMITS.recordCtB64) throw new HttpError(413, 'record_too_large');
  if (b64len(r.ciphertext_b64) < 17) throw new HttpError(400, 'bad_ciphertext');
  bytesB64(r.nonce_b64, 12, 'bad_nonce');
  if (r.aad_version !== AAD_VERSION) throw new HttpError(400, 'bad_aad_version');
  if (typeof r.deleted !== 'boolean') throw new HttpError(400, 'bad_deleted');
  return r;
}
const ROW_COLS = 'record_id, version, seq, ciphertext_b64, nonce_b64, aad_version, updated_at, deleted, device_id';
const rowOut = r => ({ record_id: r.record_id, version: r.version, seq: r.seq, ciphertext_b64: r.ciphertext_b64, nonce_b64: r.nonce_b64, aad_version: r.aad_version, updated_at: r.updated_at, deleted: !!r.deleted, device_id: r.device_id });

async function sync(request, env, ctx) {
  const { device, acct } = await session(request, env, ctx.now);
  const body = await readJson(request);
  shape(body, ['since'], ['push', 'limit']);
  const since = int(body.since, 0, Number.MAX_SAFE_INTEGER, 'bad_since');
  const limit = body.limit === undefined ? LIMITS.pullPage : int(body.limit, 1, LIMITS.pullPage, 'bad_limit');
  const push = body.push === undefined ? [] : body.push;
  if (!Array.isArray(push) || push.length > LIMITS.pushRecords) throw new HttpError(400, 'bad_push');
  await bump(env, 'sync:' + device.device_id, 60, RATE.syncMinute, ctx.now);
  const ids = new Set();
  for (const r of push) { validRecord(r); if (ids.has(r.record_id)) throw new HttpError(400, 'duplicate_record_id'); ids.add(r.record_id); }
  const accepted = [], conflicts = [];
  if (push.length) {
    const addBytes = push.reduce((a, r) => a + r.ciphertext_b64.length, 0);
    if (acct.bytes_used + addBytes > LIMITS.accountBytes || acct.record_count + push.length > LIMITS.accountRecords) {
      // a precise check: only new ids add to the record count, and replaced records give their bytes back
      const ph = [...ids].map((_, i) => '?' + (i + 2)).join(',');
      const cur = await env.DB.prepare('SELECT record_id, LENGTH(ciphertext_b64) AS n FROM records WHERE account_id = ?1 AND record_id IN (' + ph + ')').bind(acct.account_id, ...ids).all();
      const have = new Map(cur.results.map(r => [r.record_id, r.n]));
      let bytes = acct.bytes_used, count = acct.record_count;
      for (const r of push) { bytes += r.ciphertext_b64.length - (have.get(r.record_id) || 0); if (!have.has(r.record_id)) count++; }
      if (bytes > LIMITS.accountBytes || count > LIMITS.accountRecords) throw new HttpError(413, 'quota_exceeded');
    }
    const guard = 'NOT EXISTS (SELECT 1 FROM records WHERE account_id = ?1 AND record_id = ?2 AND version >= ?3)';
    const stmts = [];
    for (const r of push) {
      stmts.push(env.DB.prepare('UPDATE accounts SET next_seq = next_seq + 1 WHERE account_id = ?1 AND ' + guard).bind(acct.account_id, r.record_id, r.version));
      stmts.push(env.DB.prepare('INSERT INTO records (account_id, record_id, version, seq, ciphertext_b64, nonce_b64, aad_version, updated_at, deleted, device_id) ' +
        'SELECT ?1, ?2, ?3, a.next_seq, ?4, ?5, ?6, ?7, ?8, ?9 FROM accounts a WHERE a.account_id = ?1 AND ' + guard + ' ' +
        'ON CONFLICT(account_id, record_id) DO UPDATE SET version = excluded.version, seq = excluded.seq, ciphertext_b64 = excluded.ciphertext_b64, ' +
        'nonce_b64 = excluded.nonce_b64, aad_version = excluded.aad_version, updated_at = excluded.updated_at, deleted = excluded.deleted, device_id = excluded.device_id')
        .bind(acct.account_id, r.record_id, r.version, r.ciphertext_b64, r.nonce_b64, r.aad_version, ctx.now, r.deleted ? 1 : 0, device.device_id));
    }
    stmts.push(env.DB.prepare('UPDATE accounts SET bytes_used = (SELECT COALESCE(SUM(LENGTH(ciphertext_b64)), 0) FROM records WHERE account_id = ?1), ' +
      'record_count = (SELECT COUNT(*) FROM records WHERE account_id = ?1) WHERE account_id = ?1').bind(acct.account_id));
    await env.DB.batch(stmts);   // one D1 transaction: seq numbers are handed out in commit order, so a pull can never skip one
    const ph = [...ids].map((_, i) => '?' + (i + 2)).join(',');
    const rows = await env.DB.prepare('SELECT ' + ROW_COLS + ' FROM records WHERE account_id = ?1 AND record_id IN (' + ph + ')').bind(acct.account_id, ...ids).all();
    const byId = new Map(rows.results.map(r => [r.record_id, r]));
    for (const r of push) {
      const row = byId.get(r.record_id);
      if (row && row.version === r.version && row.nonce_b64 === r.nonce_b64 && row.device_id === device.device_id) accepted.push({ record_id: r.record_id, version: r.version, seq: row.seq });
      else if (row) conflicts.push(rowOut(row));
    }
  }
  const page = await env.DB.prepare('SELECT ' + ROW_COLS + ' FROM records WHERE account_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3').bind(acct.account_id, since, limit + 1).all();
  const more = page.results.length > limit;
  const recs = page.results.slice(0, limit).map(rowOut);
  const usage = await env.DB.prepare('SELECT bytes_used, record_count, next_seq FROM accounts WHERE account_id = ?1').bind(acct.account_id).first();
  return json({ accepted, conflicts, records: recs, next_since: recs.length ? recs[recs.length - 1].seq : since, has_more: more,
    usage: { bytes: usage.bytes_used, records: usage.record_count, max_bytes: LIMITS.accountBytes, max_records: LIMITS.accountRecords, head_seq: usage.next_seq } });
}

async function account(request, env, ctx) {
  const { device, acct } = await session(request, env, ctx.now);
  if (request.method === 'GET') {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE account_id = ?1 AND expires_at > ?2').bind(acct.account_id, ctx.now).first();
    return json({ account_id: acct.account_id, created_at: acct.created_at, bytes: acct.bytes_used, records: acct.record_count, devices: n.n, max_bytes: LIMITS.accountBytes, max_records: LIMITS.accountRecords });
  }
  const body = await readJson(request);
  if (body.action === 'delete') {
    shape(body, ['action', 'method', 'proof_b64']);
    await checkProof(env, acct, body.method, body.proof_b64, ctx.now, ctx.test);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM records WHERE account_id = ?1').bind(acct.account_id),
      env.DB.prepare('DELETE FROM devices WHERE account_id = ?1').bind(acct.account_id),
      env.DB.prepare('DELETE FROM rate_limits WHERE bucket_key = ?1').bind('fail:' + acct.account_id),
      env.DB.prepare('DELETE FROM accounts WHERE account_id = ?1').bind(acct.account_id),
    ]);
    return json({ ok: true, deleted: true });
  }
  if (body.action === 'change_passphrase') {
    shape(body, ['action', 'method', 'proof_b64', 'new_kdf_salt_b64', 'new_auth_key_b64', 'new_wrapped_dek_pass', 'revoke_other_devices']);
    await checkProof(env, acct, body.method, body.proof_b64, ctx.now, ctx.test);
    bytesB64(body.new_kdf_salt_b64, 16, 'bad_salt'); bytesB64(body.new_auth_key_b64, 32, 'bad_proof');
    const wp = sealed(body.new_wrapped_dek_pass, 'bad_wrapped_key', 128);
    if (typeof body.revoke_other_devices !== 'boolean') throw new HttpError(400, 'bad_revoke_flag');
    const serverSalt = acct.server_salt;
    const stmts = [env.DB.prepare('UPDATE accounts SET kdf_salt_b64 = ?2, verifier = ?3, wrapped_dek_pass = ?4 WHERE account_id = ?1')
      .bind(acct.account_id, body.new_kdf_salt_b64, await verifierFor(env, serverSalt, 'passphrase', body.new_auth_key_b64), JSON.stringify(wp))];
    if (body.revoke_other_devices) {
      stmts.push(env.DB.prepare('DELETE FROM devices WHERE account_id = ?1 AND device_id != ?2').bind(acct.account_id, device.device_id));
    }
    await env.DB.batch(stmts);
    return json({ ok: true });
  }
  throw new HttpError(400, 'bad_action');
}

const ROUTES = {
  '/v1/health': { GET: health },
  '/v1/salt': { POST: 'body:salt' },
  '/v1/register': { POST: 'body:register' },
  '/v1/login': { POST: 'body:login' },
  '/v1/logout': { POST: 'req:logout' },
  '/v1/devices': { GET: 'req:devices', POST: 'req:devices' },
  '/v1/sync': { POST: 'req:sync' },
  '/v1/account': { GET: 'req:account', POST: 'req:account' },
};
const H = { salt, register, login, logout, devices, sync, account };

export async function route(request, env) {
  try {
    const url = new URL(request.url);
    if (url.protocol !== 'https:') return json({ error: 'https_required' }, 403);
    const methods = ROUTES[url.pathname];
    if (!methods) return json({ error: 'not_found' }, 404);
    const h = methods[request.method];
    if (!h) return json({ error: 'method_not_allowed' }, 405, { Allow: Object.keys(methods).join(', ') });
    if (url.search) return json({ error: 'unexpected_query' }, 400);
    if (h === health) return await health();
    secret(env, 'VERIFIER_PEPPER'); secret(env, 'IP_HASH_SALT');
    const test = await isTestMode(request, env);
    const ip = clientAddress(request, test);
    const addr = await addressHash(env, ip);
    if (!(await edgeLimit(env, (test ? 't:' : '') + addr))) return json({ error: 'rate_limited' }, 429, { 'Retry-After': '60' });
    const ctx = { now: Math.floor(Date.now() / 1000), addr: (test ? 't:' : '') + addr, test };
    const [kind, name] = h.split(':');
    if (kind === 'body') return await H[name](await readJson(request), env, ctx);
    return await H[name](request, env, ctx);
  } catch (e) {
    if (e instanceof HttpError) {
      const extra = e.extra && e.extra.retry ? { 'Retry-After': String(Math.max(1, e.extra.retry)) } : {};
      return json({ error: e.code }, e.status, extra);
    }
    if (e instanceof ConfigError) return json({ error: 'server_not_configured' }, 503);
    return json({ error: 'internal_error' }, 500);   // never echo internals; nothing is logged
  }
}

export async function cleanup(env) {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM devices WHERE expires_at <= ?1').bind(now),
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(now - 2 * 86400),
  ]);
}

export default {
  fetch(request, env) { return route(request, env); },
  scheduled(_event, env, ctx) { ctx.waitUntil(cleanup(env)); },
};
