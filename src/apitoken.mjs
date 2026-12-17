// Per-process session token. Loopback is not enough: every local process could
// otherwise drive the API. The GUI reads the same file. Agents do not get it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const IS_WIN = process.platform === 'win32'

// 3.1.0 Windows: %LOCALAPPDATA%\AIME\runtime. The profile ACL limits it to this user, SYSTEM and Administrators.
// It must be a real folder, never a link or junction somebody pointed elsewhere.
export function windowsRuntimeDir(env = process.env) {
  const base = env.AIME_RUNTIME_DIR || path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'AIME', 'runtime')
  fs.mkdirSync(base, { recursive: true })
  const st = fs.lstatSync(base)
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`AIME runtime folder is not a real folder: ${base}`)
  return base
}

export function runtimeDir() {
  if (IS_WIN) return windowsRuntimeDir()
  const base = process.env.XDG_RUNTIME_DIR || path.join(os.tmpdir(), `aime-runtime-${process.getuid?.() ?? process.uid}`)
  const dir = path.join(base, 'aime')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  // The /tmp fallback is a predictable name any user can create first. Refuse a folder this user does not own.
  if (!process.env.XDG_RUNTIME_DIR) assertOwnDir(base)
  const st = fs.lstatSync(dir)
  if (st.isDirectory() && !st.isSymbolicLink() && st.uid === process.getuid?.()) {
    try { fs.chmodSync(dir, 0o700) } catch { /* checked below */ }
  }
  assertOwnDir(dir)
  return dir
}

// True directory (not a link), owned by this user. Windows has no uid, so the check is skipped there.
export function assertOwnDir(dir, uid = process.getuid?.()) {
  const st = fs.lstatSync(dir)
  if (!st.isDirectory()) throw new Error(`AIME runtime folder is not a directory: ${dir}`)
  if (uid != null && st.uid !== uid) throw new Error(`AIME runtime folder belongs to another user: ${dir}`)
  if (uid != null && (st.mode & 0o077) !== 0) throw new Error(`AIME runtime folder is open to other users (mode ${(st.mode & 0o777).toString(8)}): ${dir}`)
}

export function tokenPath() {
  return path.join(runtimeDir(), 'api-token')
}

export function socketPath() {
  if (IS_WIN) return windowsPipeName()
  return path.join(runtimeDir(), 'api.sock')
}

// 3.1.0 Windows: the private control channel is a named pipe, not a socket file. The name carries the user and an
// HMAC under a random key kept in this user's runtime folder, so another account cannot predict it and create the
// pipe first to catch AIME's requests. Node creates the pipe with the default DACL (full control: this user, SYSTEM
// and Administrators; read-only for everyone else, so no other account can send a request) and as the first
// instance, so AIME refuses to start if someone else already holds the name.
export function pipeKey(dir = runtimeDir()) {
  const file = path.join(dir, 'pipe-key')
  for (let i = 0; i < 3; i++) {
    try {
      const cur = fs.readFileSync(file, 'utf8').trim()
      if (/^[0-9a-f]{64}$/.test(cur)) return cur
      fs.rmSync(file, { force: true })
    } catch { /* create it */ }
    try {
      fs.writeFileSync(file, crypto.randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 })
    } catch (e) { if (e.code !== 'EEXIST') throw e }
  }
  throw new Error('AIME could not read its pipe key')
}

// Proof that a pipe server is this user's AIME: only processes that can read the pipe key (this user) can answer.
// The launcher checks it, so a look-alike pipe another account made after AIME stopped is never trusted.
export function pipeProof(key, ...parts) {
  return crypto.createHmac('sha256', key).update('aime-pipe-proof\0' + parts.map(String).join('\0')).digest('hex')
}

export function rotatePipeKey(dir = runtimeDir()) {
  fs.rmSync(path.join(dir, 'pipe-key'), { force: true })
  return pipeKey(dir)
}

export function windowsPipeName({ dir = runtimeDir(), user = os.userInfo().username } = {}) {
  const safe = String(user || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'user'
  const hash = crypto.createHmac('sha256', pipeKey(dir)).update(String(user) + '\0' + dir).digest('hex').slice(0, 32)
  return '\\\\.\\pipe\\aime-api-' + safe + '-' + hash
}

export function pairingSecretPath() {
  return path.join(runtimeDir(), 'pairing-secret')
}

export const TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000

export function loadSessionToken() {
  const file = tokenPath()
  try {
    const cur = fs.readFileSync(file, 'utf8').trim()
    const age = Date.now() - fs.statSync(file).mtimeMs
    if (/^[0-9a-f]{64}$/.test(cur) && age >= 0 && age < TOKEN_MAX_AGE_MS) return cur
  } catch { /* mint a new one */ }
  const token = crypto.randomBytes(32).toString('hex')
  fs.writeFileSync(file, token + '\n', { mode: 0o600 })
  try { fs.chmodSync(file, 0o600) } catch { /* mode flag is the request */ }
  return token
}

export function bearerMatches(header, token) {
  const got = Buffer.from(String(header || ''))
  const want = Buffer.from(`Bearer ${token}`)
  if (got.length !== want.length || !token) return false
  return crypto.timingSafeEqual(got, want)
}

export function tokenEquals(got, token) {
  const a = Buffer.from(String(got || ''))
  const b = Buffer.from(String(token || ''))
  if (!token || a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function cookieValue(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return ''
}

export function newJobToken() {
  return crypto.randomBytes(32).toString('hex')
}
