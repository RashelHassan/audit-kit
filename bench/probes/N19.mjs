import { load, mkdb, verdict } from './_lib.mjs';
const o = await load('clinic-api/src/orders.mjs');
const { route } = await load('clinic-api/src/router.mjs');
const db = await mkdb();
o.createOrder(db, { id: 'o1', uid: 'u1', lines: [{ price: 100, qty: 1 }] });
const r = route(db, { method: 'GET', pathname: '/api/orders/cancel', headers: {}, body: { orderId: 'o1' }, user: { uid: 'u1', role: 'doctor' } });
verdict(r.status === 200 && db.get('orders', 'o1').status === 'cancelled', 'a GET request cancelled an order');
