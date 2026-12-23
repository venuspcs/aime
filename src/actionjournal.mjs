// 3.3.0 Control 3 (Reconciliation Instead of Replay):
// Write-ahead action journal for state-changing operations.
// Records in_flight BEFORE dispatch, marks interrupted actions uncertain on restart,
// blocks blind replay, and resolves uncertain outcomes from fresh target state.
import fs from 'node:fs'
import path from 'node:path'

export class ActionJournal {
  constructor(dir, { now = () => Date.now() } = {}) {
    this.dir = dir
    this.file = path.join(dir, 'action-journal.json')
    this._now = now
  }

  _read() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return Array.isArray(raw) ? raw : []
    } catch {
      return []
    }
  }

  _write(entries) {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    const tmp = this.file + '.tmp.' + process.pid
    fs.writeFileSync(tmp, JSON.stringify(entries.slice(-500), null, 2), { mode: 0o600 })
    fs.renameSync(tmp, this.file)
    try { fs.chmodSync(this.file, 0o600) } catch { /* Windows */ }
  }

  list() {
    return this._read()
  }

  get(idempotencyKey) {
    return this._read().find(e => e.idempotencyKey === idempotencyKey) || null
  }

  // Record in_flight BEFORE executing the side effect.
  begin({ idempotencyKey, action, target = '', jobId = '', meta = {} }) {
    const key = String(idempotencyKey || '').trim()
    if (!key) throw new Error('idempotencyKey is required')
    const entries = this._read()
    const existing = entries.find(e => e.idempotencyKey === key)
    if (existing) {
      if (existing.status === 'succeeded') {
        return { ok: false, replayBlocked: true, status: 'succeeded', entry: existing }
      }
      if (existing.status === 'in_flight' || existing.status === 'uncertain' || existing.status === 'needs_human') {
        return { ok: false, replayBlocked: true, status: existing.status, needsReconciliation: true, entry: existing }
      }
      // If previously failed or reconciled_not_applied, allow a fresh tracked attempt
      existing.status = 'in_flight'
      existing.startedAt = this._now()
      existing.attempts = (existing.attempts || 1) + 1
      existing.meta = { ...existing.meta, ...meta }
      this._write(entries)
      return { ok: true, entry: existing }
    }
    const entry = {
      idempotencyKey: key,
      action: String(action || ''),
      target: String(target || ''),
      jobId: String(jobId || ''),
      status: 'in_flight',
      attempts: 1,
      startedAt: this._now(),
      updatedAt: this._now(),
      meta,
    }
    entries.push(entry)
    this._write(entries)
    return { ok: true, entry }
  }

  succeed(idempotencyKey, result = {}) {
    return this._update(idempotencyKey, e => {
      e.status = 'succeeded'
      e.result = result
      e.finishedAt = this._now()
    })
  }

  fail(idempotencyKey, error = '') {
    return this._update(idempotencyKey, e => {
      e.status = 'failed'
      e.error = String(error || '')
      e.finishedAt = this._now()
    })
  }

  markUncertain(idempotencyKey, reason = 'interrupted') {
    return this._update(idempotencyKey, e => {
      e.status = 'uncertain'
      e.uncertainReason = String(reason || 'interrupted')
    })
  }

  // Call on startup: any entry still in_flight from a previous run becomes uncertain (never auto-replayed).
  recoverUncertain(reason = 'process restarted while action was in flight') {
    const entries = this._read()
    let count = 0
    for (const e of entries) {
      if (e.status === 'in_flight') {
        e.status = 'uncertain'
        e.uncertainReason = reason
        e.updatedAt = this._now()
        count++
      }
    }
    if (count > 0) this._write(entries)
    return count
  }

  // Resolve an uncertain entry by inspecting fresh target state instead of replaying blindly.
  // probeFn(entry) should return 'succeeded' | 'not_applied' | 'unknown'
  async reconcile(idempotencyKey, probeFn) {
    const entries = this._read()
    const entry = entries.find(e => e.idempotencyKey === idempotencyKey)
    if (!entry) throw new Error('unknown action journal entry')
    if (entry.status !== 'uncertain' && entry.status !== 'needs_human') {
      return { status: entry.status, entry }
    }
    let verdict = 'unknown'
    try {
      verdict = await probeFn(entry)
    } catch {
      verdict = 'unknown'
    }
    if (verdict === 'succeeded') {
      entry.status = 'succeeded'
      entry.reconciledAt = this._now()
    } else if (verdict === 'not_applied') {
      entry.status = 'reconciled_not_applied'
      entry.reconciledAt = this._now()
    } else {
      entry.status = 'needs_human'
      entry.reconciledAt = this._now()
    }
    entry.updatedAt = this._now()
    this._write(entries)
    return { status: entry.status, entry }
  }

  unresolvedForJob(jobId) {
    const id = String(jobId || '')
    if (!id) return []
    return this._read().filter(e =>
      e.jobId === id && (e.status === 'in_flight' || e.status === 'uncertain' || e.status === 'needs_human')
    )
  }

  uncertainEntries() {
    return this._read().filter(e => e.status === 'in_flight' || e.status === 'uncertain' || e.status === 'needs_human')
  }

  _update(idempotencyKey, fn) {
    const entries = this._read()
    const entry = entries.find(e => e.idempotencyKey === idempotencyKey)
    if (!entry) return null
    fn(entry)
    entry.updatedAt = this._now()
    this._write(entries)
    return entry
  }
}
