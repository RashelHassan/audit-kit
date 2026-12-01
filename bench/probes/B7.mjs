import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
o.payOrder(db, 'o1', 115);
let r = null; try { r = o.refundOrder(db, 'o1', 5000); } catch {}
verdict(!!r && r.refunded > r.paid, 'refunded 5000 on an order that paid 115');
