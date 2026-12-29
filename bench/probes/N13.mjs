import { load, verdict } from './_lib.mjs';
const { createStore } = await load('clinic-api/src/store.mjs');
const db = createStore();
db.put('t', 'x', { v: 1 });
const a = db.get('t', 'x');
a.v = 999;
verdict(db.get('t', 'x').v === 999, 'mutating the object returned by get changed the store without put');
