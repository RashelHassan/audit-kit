import { load, mkdb, verdict } from './_lib.mjs';
const { registerSeller } = await load('shop-api/src/sellers.mjs');
const { deleteSeller } = await load('shop-api/src/admin.mjs');
const { markGoal, claimReward } = await load('shop-api/src/setup.mjs');
const db = await mkdb();
registerSeller(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
for (const m of ['profile', 'address', 'first_listing', 'first_sale', 'first_payout']) markGoal(db, 'd1', m);
deleteSeller(db, { uid: 'admin', role: 'admin' }, 'd1');
let paid = false;
try { claimReward(db, 'd1'); paid = true; } catch {}
verdict(paid, 'a soft-deleted seller claimed the setup reward');
