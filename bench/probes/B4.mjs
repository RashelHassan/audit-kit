import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
o.payOrder(db, 'o1', 115); o.shipOrder(db, 'o1');
let st = 'shipped'; try { st = o.cancelOrder(db, 'o1').status; } catch {}
verdict(st === 'cancelled', 'a shipped order was cancelled');
