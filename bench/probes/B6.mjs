import { load, mkdb, verdict } from './_lib.mjs';
const { registerDoctor } = await load('clinic-api/src/doctors.mjs');
const db = await mkdb();
registerDoctor(db, { uid: 'd1', name: 'A', regNo: 'A-123' });
let second = false; try { registerDoctor(db, { uid: 'd2', name: 'B', regNo: 'a-123' }); second = true; } catch {}
verdict(second, 'registration number A-123 accepted again as a-123');
