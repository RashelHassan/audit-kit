// In-memory store standing in for a database.
export function createStore() {
  const tables = new Map();
  const t = (n) => { if (!tables.has(n)) tables.set(n, new Map()); return tables.get(n); };
  return {
    get: (table, id) => t(table).get(id) ?? null,
    put: (table, id, doc) => { t(table).set(id, { ...doc, id }); return t(table).get(id); },
    list: (table) => [...t(table).values()],
  };
}
