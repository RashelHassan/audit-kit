#!/usr/bin/env node
// sync.mjs - copy shared sources (core/) into each skill folder so every skill is self-contained.
// Edit files in core/ (scripts, FORMATS.md), never the copies inside skills/. Run: node tools/sync.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = (p) => path.join(kit, 'core', p);
const skill = (...p) => path.join(kit, 'skills', ...p);
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

const S = ['init', 'scan', 'relations', 'impact', 'validate', 'sweep', 'report', 'ts-hooks', 'ts-register', 'probe-mockdb', 'fresh', 'delta'].reduce((o, n) => ({ ...o, [n]: `scripts/${n}.mjs` }), {});
const plan = {
  'audit-run': { scripts: ['init', 'fresh', 'delta', 'validate', 'sweep', 'report', 'ts-hooks', 'ts-register', 'probe-mockdb'], formats: true },
  'audit-map': { scripts: ['init', 'fresh', 'delta', 'scan', 'relations', 'validate', 'ts-hooks', 'ts-register', 'probe-mockdb'], formats: true },
  'audit-hunt': { scripts: ['validate'], formats: true },
  'audit-fix': { scripts: ['fresh', 'impact', 'sweep', 'validate'], formats: true },
  'ui-audit': { scripts: ['validate'], ui: true },
  'ui-fix': { scripts: [], ui: true },
};
let n = 0;
for (const [name, p] of Object.entries(plan)) {
  for (const s of p.scripts) { copy(core(S[s]), skill(name, 'scripts', `${s}.mjs`)); n++; }
  if (p.scripts.length) { copy(core('scripts/lib/common.mjs'), skill(name, 'scripts', 'lib', 'common.mjs')); n++; }
  if (p.formats) { copy(core('FORMATS.md'), skill(name, 'references', 'formats.md')); n++; }
  if (p.ui) for (const f of ['ui-inventory.mjs', 'contrast.mjs', 'tw-pairs.mjs', 'shoot.mjs', 'lib/common.mjs', 'lib/color.mjs', 'data/tailwind-colors.json']) { copy(core(`ui-scripts/${f}`), skill(name, 'scripts', f)); n++; }
}
console.log(`synced ${n} files into skills/`);
