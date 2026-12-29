import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: -1 }] });
verdict(db.get('orders', 'o1').total < 0, 'a negative quantity produced a negative order total');
