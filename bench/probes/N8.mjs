import { load, mkdb, verdict } from './_lib.mjs';
const { registerSeller } = await load('shop-api/src/sellers.mjs');
const db = await mkdb();
registerSeller(db, { uid: 'd1', name: 'A', regNo: 'A-1', role: 'admin' });
verdict(db.get('sellers', 'd1').role === 'admin', 'a caller-supplied role was stored as admin');
