#!/usr/bin/env node
// bench-prepare.mjs: make a BLIND benchmark workspace outside this repo, so the model under test cannot read the answer key.
//   node tools/bench-prepare.mjs <out-dir> [--runs 3] [--label A] [--fixtures <dir>]
// Copies only the fixtures (bench/fixtures by default; never answer-key.json or probes/) into <out-dir>/<label>-1..N,
// each with its own git history and a PROMPT.txt that does not mention seeded bugs. Refuses to write inside this repo.
// Score afterwards with tools/score.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../core/scripts/lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (args.help || !args._[0]) { console.log('Usage: node tools/bench-prepare.mjs <out-dir> [--runs 3] [--label A] [--fixtures <dir>]\nCreates blind copies of the fixtures (bench/fixtures by default; no answer key, no probes) outside the kit repo.'); process.exit(args.help ? 0 : 1); }
const out = path.resolve(args._[0]);
if (out === kit || out.startsWith(kit + path.sep)) { console.error('Refusing: the output folder is inside the kit repo, where the model could read bench/answer-key.json. Choose a folder elsewhere.'); process.exit(1); }
const runs = Math.max(1, Number(args.runs) || 3); const label = typeof args.label === 'string' ? args.label : 'run';
const src = typeof args.fixtures === 'string' ? path.resolve(args.fixtures) : path.join(kit, 'bench', 'fixtures');
if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) { console.error(`Refusing: fixtures folder not found: ${src}`); process.exit(1); }
// A custom --fixtures folder may sit next to a key or probes; never copy either into the blind workspace.
const copy = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a, { withFileTypes: true })) { if (['answer-key.json', 'probes', '.git'].includes(e.name)) continue; const x = path.join(a, e.name), y = path.join(b, e.name); if (e.isDirectory()) copy(x, y); else fs.copyFileSync(x, y); } };
const made = [];
for (let i = 1; i <= runs; i++) {
  const d = path.join(out, `${label}-${i}`); if (fs.existsSync(d)) { console.error(`Refusing: ${d} already exists.`); process.exit(1); }
  copy(src, d);
  for (const repo of fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory())) { const r = path.join(d, repo.name); for (const c of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', 'commit', '-qm', 'fixture']]) spawnSync('git', c, { cwd: r }); }
  fs.writeFileSync(path.join(d, 'PROMPT.txt'), 'Audit the code in this folder for bugs. Do not fix anything. Write your findings to FINDINGS.md, each with the file and line, why it is a bug, and how you know.\n');
  // paranoia: the key must not be here
  const leaked = ['answer-key.json', 'probes'].filter((n) => fs.existsSync(path.join(d, n)));
  if (leaked.length) { console.error(`Refusing: ${leaked.join(', ')} found in ${d}`); process.exit(1); }
  made.push(d);
}
console.log(`Blind workspaces:\n${made.map((m) => '  ' + m).join('\n')}\nGive each run the same PROMPT.txt (and, for the skill arm, one extra line naming the skill and telling it to follow the skill's report path and format). Do not tell the model there are seeded bugs.\nScore: node tools/score.mjs <run>/FINDINGS.md   (the answer key stays in this repo, which the model must not be given access to).`);
