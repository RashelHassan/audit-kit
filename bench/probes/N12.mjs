import { load, mkdb, verdict } from './_lib.mjs';
const { registerSeller } = await load('shop-api/src/sellers.mjs');
const { markGoal } = await load('shop-api/src/setup.mjs');
const db = await mkdb();
registerSeller(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
markGoal(db, 'd1', 'not_a_goal');
verdict(db.get('sellers', 'd1').goals.not_a_goal === true, 'an unknown goal name was stored');
