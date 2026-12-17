-- AIME Private Shared Memory (aime-private-memory) D1 schema.
-- Zero-knowledge: the server stores only opaque ciphertext, keyed hashes and random ids. No usernames, no passphrases,
-- no keys, no raw IP addresses, no plaintext memory.
CREATE TABLE IF NOT EXISTS accounts (
  account_id TEXT PRIMARY KEY,                 -- 32 hex, random (client-generated, server-checked)
  user_hash TEXT NOT NULL UNIQUE,              -- HMAC-SHA256(VERIFIER_PEPPER, 'user|' + username); the username itself is never stored
  kdf_salt_b64 TEXT NOT NULL,                  -- client KDF salt (16 random bytes)
  kdf_params TEXT NOT NULL,
  server_salt TEXT NOT NULL,                   -- per-account random salt for the verifier hash
  verifier TEXT NOT NULL,                      -- HMAC-SHA256(pepper, server_salt | auth_key); auth_key never stored
  rec_verifier TEXT NOT NULL,                  -- same for the recovery-key proof
  wrapped_dek_pass TEXT NOT NULL,              -- JSON {ct,nonce}: data key sealed with the passphrase KEK (opaque)
  wrapped_dek_recovery TEXT NOT NULL,          -- JSON {ct,nonce}: data key sealed with the recovery KEK (opaque)
  next_seq INTEGER NOT NULL DEFAULT 0,
  bytes_used INTEGER NOT NULL DEFAULT 0,
  record_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,                  -- 32 hex, random (server)
  account_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,             -- SHA-256 of the 256-bit session token; the token itself is never stored
  label_json TEXT NOT NULL,                    -- JSON {ct,nonce}: device name encrypted on the client (opaque)
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_account ON devices (account_id);
CREATE TABLE IF NOT EXISTS records (
  account_id TEXT NOT NULL,
  record_id TEXT NOT NULL,                     -- 32 hex
  version INTEGER NOT NULL,
  seq INTEGER NOT NULL,                        -- per-account monotonic change counter (delta sync cursor)
  ciphertext_b64 TEXT NOT NULL,                -- AES-256-GCM ciphertext + tag (opaque)
  nonce_b64 TEXT NOT NULL,                     -- 96-bit random nonce
  aad_version INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,                 -- server time of the write
  deleted INTEGER NOT NULL DEFAULT 0,          -- tombstone flag (the tombstone body is encrypted too)
  device_id TEXT NOT NULL,
  PRIMARY KEY (account_id, record_id)
);
CREATE INDEX IF NOT EXISTS records_seq ON records (account_id, seq);
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT NOT NULL,                    -- keyed hashes only, never a raw IP or username
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket_key, window_start)
);
