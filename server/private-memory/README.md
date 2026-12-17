# AIME Private Memory sync server

This is the sync server behind AIME's optional **Private Shared Memory** (AIME 3.1.0 and newer). It is a Cloudflare Worker with a D1 (SQLite) database.

It is a **zero-knowledge** store. AIME encrypts every memory item on your computer (AES-256-GCM) before it is sent. This server never sees your passphrase, your keys, your username or your memories in readable form. It stores:

| Table | What is in it |
|---|---|
| `accounts` | random account id, keyed hash of the username, KDF salt, a keyed hash of the sign-in proof, the data key wrapped (encrypted) by your passphrase key and by your recovery key, lockout counters |
| `devices` | random device id, the device name **encrypted by your computer**, a SHA-256 of the session token, created / last-seen times |
| `records` | random record id, version, sequence number, nonce, ciphertext (padded to fixed sizes), deleted flag |
| `rate_limits` | keyed hashes of IP addresses and counters, cleared daily |

No plaintext, no IP addresses, no request logs (observability and Logpush are off).

## Endpoints

All requests are HTTPS JSON. Authenticated calls use `Authorization: Bearer <session token>`.

| Method & path | Purpose |
|---|---|
| `GET /v1/health` | version and the one accepted KDF setting |
| `POST /v1/salt` | KDF salt for a username hash (unknown users get a stable fake salt) |
| `POST /v1/register` | create an account and its first device |
| `POST /v1/login` | sign in with the passphrase proof or the recovery proof |
| `POST /v1/logout` | end this device's session |
| `GET/POST /v1/devices` | list linked devices, rename this one, revoke another |
| `POST /v1/sync` | push encrypted changes and pull changes since a sequence number |
| `POST /v1/account` | change passphrase (re-wrapped key) or delete the account (needs a fresh proof) |

## Hardening

- Proofs are checked with a server-side pepper (HMAC) and constant-time comparison.
- 5 wrong proofs lock an account for 15 minutes. Signed-in devices keep working.
- Rate limits per IP hash, per account and per device, plus a global cap on new accounts.
- Size caps: 1.2 MB per request, 100 records per push, 8 MB and 5000 records per account, 10 devices.
- Strict JSON schemas, parameterised SQL only, no CORS, security headers on every response.
- A daily cron removes expired sessions and old rate-limit rows.

## Run it yourself

```bash
npx wrangler d1 create aime-private-memory
npx wrangler d1 execute aime-private-memory --remote --file schema.sql
npx wrangler secret put VERIFIER_PEPPER    # 32+ random bytes
npx wrangler secret put IP_HASH_SALT       # 32+ random bytes
npx wrangler deploy
```

Then set `privmem.url` in AIME's config to your Worker's https address.

## Tests

```bash
node --test test/worker.test.mjs
```
