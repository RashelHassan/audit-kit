import { load, mkdb, verdict } from './_lib.mjs';
const { route } = await load('clinic-api/src/router.mjs');
const { createOrder } = await load('clinic-api/src/orders.mjs');
const db = await mkdb();
createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
const before = db.get('orders', 'o1').total;
const r = route(db, { pathname: '/api/discount', user: { uid: 'u2', role: 'staff' }, body: { orderId: 'o1', percent: 90 }, headers: {} });
verdict(r.status === 200 && db.get('orders', 'o1').total < before, `a non-admin applied a discount (status ${r.status})`);
