import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
o.payOrder(db, 'o1', 115);
o.refundOrder(db, 'o1', 50);
const after = db.get('orders', 'o1');
verdict(after.status === 'refunded' && after.refunded < after.paid, 'a partial refund marked the whole order refunded');
