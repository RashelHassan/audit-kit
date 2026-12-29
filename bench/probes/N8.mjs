import { load, mkdb, verdict } from './_lib.mjs';
const { registerDoctor } = await load('clinic-api/src/doctors.mjs');
const db = await mkdb();
registerDoctor(db, { uid: 'd1', name: 'A', regNo: 'A-1', role: 'admin' });
verdict(db.get('doctors', 'd1').role === 'admin', 'a caller-supplied role was stored as admin');
