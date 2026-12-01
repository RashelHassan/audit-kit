// probe-mockdb.mjs - in-memory stand-in for a get/list/query/count/runTransaction Firestore-style client. Copy and adapt to the repo's own db interface.
// In-memory stand-in for QueryableDb (same shape as docrx/tests/onboardingBonus.test.ts).
export class MockDb {
  docs = new Map();
  async get(p) { const d = this.docs.get(p); return d ? JSON.parse(JSON.stringify(d)) : null; }
  async list(parent, col, o = {}) {
    const prefix = parent ? `${parent}/${col}/` : `${col}/`; const out = [];
    for (const [k, v] of this.docs) if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) out.push({ id: k.slice(prefix.length), ...JSON.parse(JSON.stringify(v)) });
    return out.slice(0, o.limit || 50);
  }
  async query(col, o = {}) {
    const prefix = `${col}/`; const out = [];
    for (const [k, v] of this.docs) {
      if (!k.startsWith(prefix) || k.slice(prefix.length).includes('/')) continue;
      if ((o.where || []).every((w) => v[w.field] === w.value)) out.push({ id: k.slice(prefix.length), ...JSON.parse(JSON.stringify(v)) });
    }
    return out.slice(0, o.limit || 50);
  }
  async count(col, o) { return (await this.query(col, { where: o?.where || [], limit: 10000 })).length; }
  async runTransaction(fn) {
    const tx = { get: (p) => this.get(p), set: (p, d) => { this.docs.set(p, JSON.parse(JSON.stringify(d))); },
      create: (p, d) => { if (this.docs.has(p)) throw new Error('ALREADY_EXISTS'); this.docs.set(p, JSON.parse(JSON.stringify(d))); },
      delete: (p) => { this.docs.delete(p); } };
    return fn(tx);
  }
}
