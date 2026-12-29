#!/usr/bin/env node
// bench-report.mjs - aggregate score.mjs --json outputs into per-arm mean/spread, and gate a release.
//   node tools/bench-report.mjs <dir> [--min-recall 0.75] [--min-confirmed 5] [--max-false 2] [--max-dumps 0] [--json]
// Layout: <dir>/<arm>/<run>.json (for example results/A/1.json, results/A/2.json, results/B/1.json).
// Every run must meet every bar that is given: the bench README asks for 3 runs out of 3, not a lucky mean.
// A run with `review` above 0 also fails: its recall is not final until a person judges the review list.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from '../core/scripts/lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) {
  console.log('Usage: node tools/bench-report.mjs <dir> [--min-recall 0.75] [--min-confirmed 5] [--max-false 2] [--max-dumps 0] [--json]\nReads <dir>/<arm>/<run>.json (score.mjs --json), prints mean/spread per arm, and exits 1 if any run misses a bar or has review > 0.');
  process.exit(args.help ? 0 : 1);
}
const dir = path.resolve(args._[0]);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = fs.existsSync(dir) ? walk(dir).filter((f) => f.endsWith('.json')) : [];
if (!files.length) { console.error(`No score JSON files under ${dir}. Write them with: node tools/score.mjs <run>/FINDINGS.md --json > ${path.basename(dir)}/A/1.json`); process.exit(1); }

const runs = [];
for (const f of files) {
  try {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (typeof d.recall !== 'number' || typeof d.found !== 'number') throw new Error('not a score.mjs --json output');
    runs.push({ arm: path.relative(dir, f).split(path.sep)[0], file: f, ...d });
  } catch (e) { console.error(`cannot read ${f}: ${e.message}`); process.exit(1); }
}
const arms = [...new Set(runs.map((r) => r.arm))].sort();
const stat = (xs) => ({ n: xs.length, mean: xs.reduce((a, b) => a + b, 0) / xs.length, min: Math.min(...xs), max: Math.max(...xs) });
/** `proven` is only present in results scored with --verify-repros; absent means "not measured". */
const provenStat = (rs) => { const xs = rs.filter((r) => typeof r.proven === 'number').map((r) => r.proven); return xs.length ? stat(xs) : null; };
const rows = arms.map((arm) => {
  const rs = runs.filter((r) => r.arm === arm);
  return { arm, n: rs.length, recall: stat(rs.map((r) => r.recall)), confirmed: stat(rs.map((r) => r.confirmed || 0)), fa: stat(rs.map((r) => r.falseAlarms || 0)), dumps: stat(rs.map((r) => r.dumps || 0)), review: stat(rs.map((r) => r.review || 0)), proven: provenStat(rs) };
});

if (args.json) console.log(JSON.stringify({ runs: runs.map(({ arm, file, recall, found, confirmed, falseAlarms, dumps, review, proven }) => ({ arm, file: path.relative(dir, file), recall, found, confirmed, falseAlarms, dumps, ...(typeof review === 'number' ? { review } : {}), ...(typeof proven === 'number' ? { proven } : {}) })), arms: rows }, null, 2));
else {
  console.log('# Benchmark report\n');
  console.log('| arm | runs | recall mean (min–max) | confirmed mean | false alarms mean (max) | dumps | review mean (max) | proven |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.arm} | ${r.n} | ${r.recall.mean.toFixed(2)} (${r.recall.min.toFixed(2)}–${r.recall.max.toFixed(2)}) | ${r.confirmed.mean.toFixed(1)} | ${r.fa.mean.toFixed(1)} (${r.fa.max}) | ${r.dumps.mean.toFixed(1)} | ${r.review.mean.toFixed(1)} (${r.review.max}) | ${r.proven ? `${r.proven.mean.toFixed(1)} (${r.proven.min}–${r.proven.max})` : '-'} |`);
  console.log(`\n${runs.length} run(s) in ${arms.length} arm(s). Every run is checked; a mean cannot hide a bad run.`);
  console.log("`proven` is shown when the result files were scored with --verify-repros, and '-' when they were not.");
  console.log('A run with `review` above 0 fails: its recall is not final until a person judges the review list.');
}

const bad = [];
const bar = (k, v) => typeof args[k] === 'string' && v < Number(args[k]);
for (const r of runs) {
  const where = `${r.arm}/${path.basename(r.file)}`;
  if (bar('min-recall', r.recall)) bad.push(`${where}: recall ${r.recall} < ${args['min-recall']}`);
  if (bar('min-confirmed', r.confirmed || 0)) bad.push(`${where}: confirmed ${r.confirmed || 0} < ${args['min-confirmed']}`);
  if (typeof args['max-false'] === 'string' && (r.falseAlarms || 0) > Number(args['max-false'])) bad.push(`${where}: false alarms ${r.falseAlarms || 0} > ${args['max-false']}`);
  if (typeof args['max-dumps'] === 'string' && (r.dumps || 0) > Number(args['max-dumps'])) bad.push(`${where}: name-dumps ${r.dumps || 0} > ${args['max-dumps']}`);
  if (typeof r.review === 'number' && r.review > 0) bad.push(`${where}: review ${r.review} > 0; recall is not final until the review list is judged`);
}
if (bad.length) { console.error('\nFAIL:\n' + bad.join('\n')); process.exit(1); }
console.log('\nPASS: every run met the bar.');
