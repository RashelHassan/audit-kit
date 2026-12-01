import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }], now: 0 });
o.startCheckout(db, 'o1');
o.expireHolds(db, 10 * 60 * 60_000);
verdict(db.get('orders', 'o1').status === 'checkout', 'an abandoned checkout hold never expires (stock held forever)');
