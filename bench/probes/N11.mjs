import { load, mkdb, verdict } from './_lib.mjs';
const { route } = await load('shop-api/src/router.mjs');
const db = await mkdb();
const r = route(db, { pathname: '/api/sellers/delete', headers: {}, body: { uid: 'd1' }, user: { uid: 'u1', role: 'seller' } });
verdict(r.status === 400, 'an authorization failure was returned as HTTP 400');
