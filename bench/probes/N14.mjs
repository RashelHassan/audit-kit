import { load, mkdb, verdict } from './_lib.mjs';
const { registerDoctor } = await load('clinic-api/src/doctors.mjs');
const { deleteDoctor } = await load('clinic-api/src/admin.mjs');
const db = await mkdb();
registerDoctor(db, { uid: 'd1', name: 'A', regNo: 'A-1' });
deleteDoctor(db, { uid: 'admin', role: 'admin' }, 'd1');
let threw = false;
try { registerDoctor(db, { uid: 'd2', name: 'B', regNo: 'A-1' }); } catch { threw = true; }
verdict(threw, "a soft-deleted doctor's registration number cannot be reused");
