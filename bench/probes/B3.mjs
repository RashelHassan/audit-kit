// Static check: a vendored copy nothing imports is dead weight that drifts from the real code.
import fs from 'node:fs'; import path from 'node:path';
import { ROOT, verdict } from './_lib.mjs';
const copy = path.join(ROOT, 'clinic-desk/api_copy/orders.mjs');
const exists = fs.existsSync(copy);
let referenced = false;
for (const f of ['clinic-desk/app.js', 'clinic-desk/index.html']) { try { if (fs.readFileSync(path.join(ROOT, f), 'utf8').includes('api_copy')) referenced = true; } catch {} }
verdict(exists && !referenced, 'clinic-desk/api_copy/orders.mjs exists and nothing references it');
