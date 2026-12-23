// 3.3.0 Control 4 (Exact-Call Approvals):
// Cryptographically binds human approval to the exact action, canonical arguments,
// and observed target state. Single-use, TTL-bounded, HMAC-SHA256 signed with a
// process-only host secret that never enters the agent sandbox.
import crypto from 'node:crypto'

export const DEFAULT_APPROVAL_TTL_MS = 10 * 60 * 1000

export function canonicalize(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']'
  const keys = Object.keys(value).sort()
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}'
}

export function callDigest({ action, args = {}, targetStateHash = '', observationId = '' }) {
  const payload = canonicalize({
    action: String(action || ''),
    args: args ?? {},
    targetStateHash: String(targetStateHash || ''),
    observationId: String(observationId || ''),
  })
  return crypto.createHash('sha256').update(payload).digest('hex')
}

export class ExactApprovalGate {
  constructor({ secret, now = () => Date.now() } = {}) {
    this._secret = secret ? Buffer.from(secret) : crypto.randomBytes(32)
    this._now = now
    this._grants = new Map()   // nonce -> { requestId, digest, observationId, expiresAt, used }
  }

  _sign(payload) {
    return crypto.createHmac('sha256', this._secret).update(payload).digest('hex')
  }

  issue({ requestId = '', action, args = {}, targetStateHash = '', observationId = '', ttlMs = DEFAULT_APPROVAL_TTL_MS }) {
    const digest = callDigest({ action, args, targetStateHash, observationId })
    const nonce = crypto.randomBytes(16).toString('hex')
    const expiresAt = this._now() + Math.max(1000, Number(ttlMs) || DEFAULT_APPROVAL_TTL_MS)
    const body = `${nonce}.${digest}.${expiresAt}`
    const sig = this._sign(body)
    const token = `${body}.${sig}`
    this._grants.set(nonce, {
      requestId: String(requestId || ''),
      digest,
      observationId: String(observationId || ''),
      expiresAt,
      used: false,
    })
    this._prune()
    return { token, digest, nonce, requestId: String(requestId || ''), expiresAt }
  }

  consume(token, { action, args = {}, targetStateHash = '', observationId = '' }) {
    const raw = String(token || '')
    const parts = raw.split('.')
    if (parts.length !== 4) throw new Error('invalid approval token format')
    const [nonce, tokenDigest, expStr, sig] = parts
    const body = `${nonce}.${tokenDigest}.${expStr}`
    const expectedSig = this._sign(body)
    const a = Buffer.from(sig, 'utf8')
    const b = Buffer.from(expectedSig, 'utf8')
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new Error('approval signature verification failed')
    }
    const grant = this._grants.get(nonce)
    if (!grant) throw new Error('approval token unknown or invalidated')
    if (grant.used) throw new Error('approval token already used (single-use)')
    if (this._now() > grant.expiresAt) {
      this._grants.delete(nonce)
      throw new Error('approval token expired')
    }
    const actualDigest = callDigest({ action, args, targetStateHash, observationId })
    if (actualDigest !== grant.digest || actualDigest !== tokenDigest) {
      throw new Error('approval does not match exact call arguments or target state')
    }
    grant.used = true
    return { ok: true, digest: actualDigest, requestId: grant.requestId }
  }

  invalidateByObservation(observationId) {
    const id = String(observationId || '')
    if (!id) return 0
    let removed = 0
    for (const [nonce, g] of this._grants.entries()) {
      if (g.observationId === id) { this._grants.delete(nonce); removed++ }
    }
    return removed
  }

  invalidateByRequest(requestId) {
    const id = String(requestId || '')
    if (!id) return 0
    let removed = 0
    for (const [nonce, g] of this._grants.entries()) {
      if (g.requestId === id) { this._grants.delete(nonce); removed++ }
    }
    return removed
  }

  activeCount() {
    this._prune()
    let n = 0
    for (const g of this._grants.values()) if (!g.used) n++
    return n
  }

  _prune() {
    const t = this._now()
    for (const [nonce, g] of this._grants.entries()) {
      if (t > g.expiresAt && !g.used) this._grants.delete(nonce)
    }
    if (this._grants.size > 1000) {
      const oldest = [...this._grants.keys()].slice(0, this._grants.size - 500)
      for (const k of oldest) this._grants.delete(k)
    }
  }
}
