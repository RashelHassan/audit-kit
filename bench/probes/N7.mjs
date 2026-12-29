import { load, mkdb, verdict } from './_lib.mjs';
const { registerDoctor } = await load('clinic-api/src/doctors.mjs');
const { deleteDoctor } = await load('clinic-api/src/admin.mjs');
const { markMilestone, claimBonus } = await load('clinic-api/src/onboarding.mjs');
const db = await mkdb();
registerDoctor(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
for (const m of ['profile', 'chamber', 'first_patient', 'first_rx', 'first_print']) markMilestone(db, 'd1', m);
deleteDoctor(db, { uid: 'admin', role: 'admin' }, 'd1');
let paid = false;
try { claimBonus(db, 'd1'); paid = true; } catch {}
verdict(paid, 'a soft-deleted doctor claimed the onboarding bonus');
