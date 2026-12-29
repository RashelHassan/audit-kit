import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
o.payOrder(db, 'o1', 1);
const paid = db.get('orders', 'o1');
verdict(paid.status === 'paid' && paid.paid < paid.total, `an order was marked paid for ${paid.paid} of ${paid.total}`);
