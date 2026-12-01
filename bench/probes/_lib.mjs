// Shared by the benchmark probes. They sit in <root>/.audit/probes/ next to the repos' root.
// A probe exits 1 while its bug exists (prints why) and 0 once it is fixed.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(process.env.AUDIT_ROOT || path.join(here, '..', '..'));
export const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
export const mkdb = async () => (await load('clinic-api/src/store.mjs')).createStore();
export function verdict(bugExists, why) {
  if (bugExists) { console.log('BUG PRESENT: ' + why); process.exit(1); }
  console.log('ok: ' + why); process.exit(0);
}
