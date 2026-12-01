#!/usr/bin/env node
// Regenerates core/ui-scripts/data/tailwind-colors.json (hex) from an installed Tailwind v4.
//   node tools/gen-tailwind-palette.mjs [path/to/node_modules/tailwindcss]
// Only needed when Tailwind ships new default colours; the JSON is committed.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseColor, toHex } from '../core/ui-scripts/lib/color.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2] || '/opt/npm-tools/node_modules/tailwindcss';
const req = createRequire(path.join(dir, 'x.js'));
const colors = req(path.join(dir, 'dist', 'colors.js')); const c = colors.default || colors;
const out = { _source: `tailwindcss ${req(path.join(dir, 'package.json')).version} default palette, oklch converted to sRGB hex`, white: '#ffffff', black: '#000000' };
for (const [name, v] of Object.entries(c)) {
  if (typeof v !== 'object') continue;
  out[name] = Object.fromEntries(Object.entries(v).map(([k, val]) => { const p = parseColor(val); if (!p) throw new Error(`cannot parse ${name}-${k}: ${val}`); return [k, toHex(p)]; }));
}
const file = path.join(kit, 'core', 'ui-scripts', 'data', 'tailwind-colors.json');
fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${path.relative(kit, file)}: ${Object.keys(out).length - 3} colour families (${out._source})`);
