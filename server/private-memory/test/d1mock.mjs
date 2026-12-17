// Minimal D1 mock over node:sqlite for local tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

class Stmt {
  constructor(db, sql) { this.db = db; this.sql = sql; this.args = []; }
  bind(...a) { const s = new Stmt(this.db, this.sql); s.args = a; return s; }
  _p() { return this.db.prepare(this.sql.replace(/\?(\d+)/g, '?')); }
  _args() {
    // ?N placeholders: expand to positional order of appearance
    const order = [...this.sql.matchAll(/\?(\d+)/g)].map(m => Number(m[1]) - 1);
    return order.map(i => this.args[i]);
  }
  async first() { const r = this._p().get(...this._args()); return r ? { ...r } : null; }
  async all() { return { results: this._p().all(...this._args()).map(r => ({ ...r })) }; }
  async run() { const i = this._p().run(...this._args()); return { meta: { changes: i.changes } }; }
}
export function makeDB(schemaPath) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(schemaPath, 'utf8'));
  return {
    raw: db,
    prepare(sql) { return new Stmt(db, sql); },
    async batch(stmts) { const out = []; for (const s of stmts) out.push(/^\s*select/i.test(s.sql) ? await s.all() : await s.run()); return out; },
  };
}
