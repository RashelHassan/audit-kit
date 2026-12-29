import { load, mkdb, verdict } from './_lib.mjs';
const { route } = await load('clinic-api/src/router.mjs');
const db = await mkdb();
const r = route(db, { pathname: '/api/doctors/delete', headers: {}, body: { uid: 'd1' }, user: { uid: 'u1', role: 'doctor' } });
verdict(r.status === 400, 'an authorization failure was returned as HTTP 400');
