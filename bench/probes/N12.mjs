import { load, mkdb, verdict } from './_lib.mjs';
const { registerDoctor } = await load('clinic-api/src/doctors.mjs');
const { markMilestone } = await load('clinic-api/src/onboarding.mjs');
const db = await mkdb();
registerDoctor(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
markMilestone(db, 'd1', 'not_a_milestone');
verdict(db.get('doctors', 'd1').milestones.not_a_milestone === true, 'an unknown milestone name was stored');
