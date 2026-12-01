import { load, verdict } from './_lib.mjs';
const w = await load('clinic-api/src/webhook.mjs');
const ok = w.verifySignature({ headers: { 'x-signature': 'not-a-real-signature' }, body: { orderId: 'o1', amount: 1 } }, 'shh');
verdict(ok === true, 'any non-empty x-signature header passes verification');
