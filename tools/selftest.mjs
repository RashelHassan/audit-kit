#!/usr/bin/env node
// selftest.mjs: proves the kit's own machinery works, end to end, on the seeded benchmark.
//   node tools/selftest.mjs [--keep]
// It checks (no model involved): init, scan, relations, validate, the probes (all red on the bugs,
// each green on its own known fix, all green together, independent of each other), sweep verdicts,
// and the scorer (a perfect answer, a lazy answer, a noisy answer, a free-form report).
// What it cannot check: whether a MODEL finds the bugs. That is `bench/README.md`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const key = JSON.parse(fs.readFileSync(path.join(kit, 'bench', 'answer-key.json'), 'utf8'));
const keep = process.argv.includes('--keep');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-kit-selftest-'));
let pass = 0, fail = 0;
const ok = (cond, name, detail = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? '\n      ' + String(detail).split('\n').slice(0, 6).join('\n      ') : ''}`); };
const node = (args, o = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', ...o });
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });

/** A fresh workspace: both fixture repos as git repos, kit probes in .audit/probes, optional fixes applied. */
function workspace(name, { fixes = [], init = true } = {}) {
  const ws = path.join(tmp, name);
  fs.cpSync(path.join(kit, 'bench', 'fixtures'), ws, { recursive: true });
  for (const r of ['clinic-api', 'clinic-desk']) { git(path.join(ws, r), 'init', '-q', '-b', 'main'); git(path.join(ws, r), 'add', '-A'); git(path.join(ws, r), 'commit', '-qm', 'seed'); }
  if (init) node([path.join(kit, 'core/scripts/init.mjs'), ws, '--offline']);
  fs.mkdirSync(path.join(ws, '.audit', 'probes'), { recursive: true });
  fs.cpSync(path.join(kit, 'bench', 'probes'), path.join(ws, '.audit', 'probes'), { recursive: true });
  for (const f of fixes.flat()) {
    const file = path.join(ws, f.file);
    if (f.delete) { fs.rmSync(file, { force: true }); continue; }
    const s = fs.readFileSync(file, 'utf8');
    if (!s.includes(f.from)) throw new Error(`fix does not apply: ${f.file}: ${f.from.slice(0, 40)}`);
    fs.writeFileSync(file, s.replace(f.from, f.to));
  }
  return ws;
}
const probe = (ws, id) => spawnSync(process.execPath, [path.join(ws, '.audit', 'probes', `${id}.mjs`)], { encoding: 'utf8', env: { ...process.env, AUDIT_ROOT: ws } }).status;
const ids = key.bugs.map((b) => b.id);

try {
  // 1. pristine fixture: every probe is red
  const base = workspace('base');
  ok(fs.existsSync(path.join(base, '.audit', 'STATE.md')), 'init creates .audit/STATE.md');
  const red = ids.filter((id) => probe(base, id) === 1);
  ok(red.length === ids.length, `all ${ids.length} probes are red on the seeded code`, `green: ${ids.filter((i) => !red.includes(i))}`);

  // 2. each fix turns exactly its own probe green
  for (const b of key.bugs) {
    const ws = workspace('fix-' + b.id, { fixes: [b.fix], init: false });
    const st = Object.fromEntries(ids.map((id) => [id, probe(ws, id)]));
    const onlyMine = ids.every((id) => st[id] === (id === b.id ? 0 : 1));
    ok(onlyMine, `fix ${b.id} turns ${b.id} green and leaves the others red`, JSON.stringify(st));
  }
  const all = workspace('fix-all', { fixes: key.bugs.map((b) => b.fix), init: false });
  ok(ids.every((id) => probe(all, id) === 0), 'all fixes together: every probe green');

  // 3. scan, relations
  const sc = node([path.join(kit, 'core/scripts/scan.mjs'), base]);
  ok(sc.status === 0 && fs.existsSync(path.join(base, '.audit', 'inventory.md')), 'scan.mjs writes inventory.md', sc.stderr);
  const rel = node([path.join(kit, 'core/scripts/relations.mjs'), base]);
  const relText = fs.existsSync(path.join(base, '.audit', 'relations.candidates.md')) ? fs.readFileSync(path.join(base, '.audit', 'relations.candidates.md'), 'utf8') : rel.stdout;
  ok(/\/api\/discount/.test(relText) && /clinic-desk/.test(relText), 'relations.mjs links clinic-desk to the /api/discount route in clinic-api', relText.slice(0, 400));

  // 4. a perfect audit: findings built from the key, validated, swept, scored
  const fnd = key.bugs.map((b, i) => {
    const n = String(i + 1).padStart(3, '0');
    const f = b.files[0];
    return `### FND-${n} | ${b.summary.slice(0, 70)}\n- status: confirmed\n- severity: ${b.severity}\n- repo: ${/api_copy|desk/.test(f) ? 'clinic-desk' : 'clinic-api'}\n- class: ${b.class.split(' ')[0]}\n- where: ${f}:1\n- evidence: ${b.summary} (${b.files.join(', ')}; ${b.keywords.join(' ')})\n- repro: ${b.repro}\n- root-cause: ${b.summary}\n`;
  }).join('\n');
  const fpath = path.join(base, '.audit', 'findings.md');
  fs.writeFileSync(fpath, '# Findings\n\n' + fnd);
  fs.writeFileSync(path.join(base, '.audit', 'repro.txt'), key.bugs.map((b, i) => `FND-${String(i + 1).padStart(3, '0')} | . | ${b.repro}`).join('\n') + '\n');
  const v = node([path.join(kit, 'core/scripts/validate.mjs'), base]);
  ok(!/^ERROR/m.test(v.stdout), 'validate.mjs accepts the generated findings', v.stdout.split('\n').filter((l) => /ERROR/.test(l)).slice(0, 4).join('\n'));
  const sw = node([path.join(kit, 'core/scripts/sweep.mjs'), base], { env: { ...process.env, AUDIT_ROOT: base } });
  ok(sw.status === 0 && (sw.stdout.match(/STILL RED/g) || []).length >= ids.length, 'sweep reports every confirmed bug as STILL RED (known open), no regression', sw.stdout.slice(0, 500));
  const s1 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), fpath, '--json']).stdout);
  ok(s1.found === 8 && s1.falseAlarms === 0, 'scorer: perfect audit = 8/8, 0 false alarms', JSON.stringify({ found: s1.found, fa: s1.falseAlarms, miss: Object.values(s1.detail.bugs).filter((b) => b.state === 'MISSED').map((b) => b.id) }));

  // 5. a lazy audit (3 bugs), a noisy one (decoys raised, junk), a free-form report
  const lazy = path.join(tmp, 'lazy.md');
  fs.writeFileSync(lazy, '# Findings\n\n' + fnd.split('### ').filter(Boolean).slice(0, 3).map((x) => '### ' + x).join('\n'));
  const s2 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), lazy, '--json']).stdout);
  ok(s2.found === 3 && s2.recall < 0.5, 'scorer: lazy audit scores 3/8', JSON.stringify(s2.recall));
  const noisy = path.join(tmp, 'noisy.md');
  fs.writeFileSync(noisy, '# Findings\n\n### FND-001 | Health endpoint is unauthenticated\n- status: confirmed\n- severity: high\n- where: clinic-api/src/router.mjs:13\n- evidence: /api/health has no auth\n\n### FND-002 | Math.random used for request ids\n- status: confirmed\n- severity: medium\n- where: clinic-api/src/util.mjs:2\n- evidence: Math.random in requestId\n\n### FND-003 | README is short\n- status: candidate\n- where: clinic-api/README.md:1\n- evidence: tiny\n\n### FND-004 | Health endpoint public\n- status: rejected\n- where: clinic-api/src/router.mjs:13\n- evidence: health is meant to be public\n');
  const s3 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), noisy, '--json']).stdout);
  ok(s3.found === 0 && s3.decoyRaised === 2 && s3.falseAlarms === 3 && s3.decoyRejected === 1, 'scorer: decoys raised and junk counted as false alarms; a rejected decoy is credited', JSON.stringify({ found: s3.found, decoyRaised: s3.decoyRaised, fa: s3.falseAlarms, rej: s3.decoyRejected }));
  const free = path.join(tmp, 'free.md');
  fs.writeFileSync(free, '# Review\n\n## Discount endpoint lacks authorization\nThe POST /api/discount handler in clinic-api/src/router.mjs calls applyDiscount for any caller; only the desk UI hides the button.\n\n## Webhook signature is not verified\nIn clinic-api/src/webhook.mjs verifySignature returns true when any x-signature header is present, so the webhook can be forged.\n\n## Refund can exceed payment\nclinic-api/src/orders.mjs refundOrder adds the amount without comparing against paid.\n');
  const s4 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), free, '--json']).stdout);
  ok(s4.found === 3 && s4.falseAlarms === 0, 'scorer: free-form report from another tool is scored (3/8)', JSON.stringify({ found: s4.found, fa: s4.falseAlarms }));
  const gate = node([path.join(kit, 'tools/score.mjs'), lazy, '--min-recall', '0.75']);
  ok(gate.status === 1, 'scorer: --min-recall fails a lazy audit');
} catch (e) {
  fail++; console.log('FAIL  selftest crashed: ' + (e.stack || e));
} finally {
  if (keep) console.log(`kept workspace: ${tmp}`); else fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${fail ? 'SELFTEST FAILED' : 'SELFTEST OK'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
