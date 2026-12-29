import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const { route } = await load('clinic-api/src/router.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'victim', lines: [{ price: 100, qty: 1 }] });
o.payOrder(db, 'o1', 115);
const r = route(db, { pathname: '/api/orders/refund', headers: {}, body: { orderId: 'o1', amount: 50 }, user: { uid: 'attacker', role: 'doctor' } });
verdict(r.status === 200 && db.get('orders', 'o1').refunded > 0, 'another user refunded the order with no ownership check');
