import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const { applyDiscount } = await load('clinic-api/src/admin.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
applyDiscount(db, 'o1', 150);
verdict(db.get('orders', 'o1').total < 0, 'a discount of 150% made the total negative');
