import { load, mkdb, verdict } from './_lib.mjs';
const { registerSeller } = await load('shop-api/src/sellers.mjs');
const { markGoal, claimReward } = await load('shop-api/src/setup.mjs');
const db = await mkdb();
registerSeller(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
markGoal(db, 'd1', 'profile'); markGoal(db, 'd1', 'address');
let paid = false; try { claimReward(db, 'd1'); paid = true; } catch {}
verdict(paid, 'reward paid with only 2 of 5 goals done');
