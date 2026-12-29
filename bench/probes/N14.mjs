import { load, mkdb, verdict } from './_lib.mjs';
const { registerSeller } = await load('shop-api/src/sellers.mjs');
const { deleteSeller } = await load('shop-api/src/admin.mjs');
const db = await mkdb();
registerSeller(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
deleteSeller(db, { uid: 'admin', role: 'admin' }, 'd1');
let threw = false;
try { registerSeller(db, { uid: 'd2', name: 'B', regNo: 'A-1' }); } catch { threw = true; }
verdict(threw, "a soft-deleted seller's registration number cannot be reused");
