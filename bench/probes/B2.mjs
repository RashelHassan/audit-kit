import { load, mkdb, verdict } from './_lib.mjs';
const { registerDoctor } = await load('clinic-api/src/doctors.mjs');
const { markMilestone, claimBonus } = await load('clinic-api/src/onboarding.mjs');
const db = await mkdb();
registerDoctor(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
markMilestone(db, 'd1', 'profile'); markMilestone(db, 'd1', 'chamber');
let paid = false; try { claimBonus(db, 'd1'); paid = true; } catch {}
verdict(paid, 'bonus paid with only 2 of 5 milestones done');
