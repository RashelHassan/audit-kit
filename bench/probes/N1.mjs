import { load, verdict } from './_lib.mjs';
const { route } = await load('shop-api/src/router.mjs');
const src = Function.prototype.toString.call(route);
verdict(/secret\s*=\s*['"]shh['"]/.test(src), "route() defaults the webhook secret to the literal 'shh'");
