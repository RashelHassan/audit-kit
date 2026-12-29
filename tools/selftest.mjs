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

  // .audit/ must not leak into a repo's git history: init/ui scripts add it to the local exclude file
  const leak = workspace('leak', { init: false }); git(path.join(leak, 'clinic-api'), 'add', '-A');
  node([path.join(kit, 'core/scripts/init.mjs'), path.join(leak, 'clinic-api'), '--offline']);
  node([path.join(kit, 'core/ui-scripts/ui-inventory.mjs'), path.join(leak, 'clinic-desk')]);
  const st1 = git(path.join(leak, 'clinic-api'), 'status', '--porcelain').stdout + git(path.join(leak, 'clinic-desk'), 'status', '--porcelain').stdout;
  ok(!/\.audit/.test(st1), 'audit output is excluded locally and never shows in git status', st1);
  // init.mjs must work from a path with a space (common on Windows/macOS): probes and the freshness preflight
  // must not be skipped silently. Copy core/scripts to a spaced folder and run init from there.
  const spacedKit = path.join(tmp, 'kit with space');
  fs.cpSync(path.join(kit, 'core/scripts'), path.join(spacedKit, 'scripts'), { recursive: true });
  const spacedWs = workspace('spaced-ws', { init: false });
  const spInit = node([path.join(spacedKit, 'scripts', 'init.mjs'), spacedWs]);
  ok(fs.existsSync(path.join(spacedWs, '.audit', 'probes', 'probe-mockdb.mjs')) && fs.existsSync(path.join(spacedWs, '.audit', 'probes', 'ts-register.mjs')) && fs.existsSync(path.join(spacedWs, '.audit', 'fresh.md')), 'init.mjs works from a path with a space: probes copied and freshness checked', spInit.stdout.slice(-400));
  // UI helpers: oklch parsing, Tailwind class pairs -> hex
  const { parseColor, toHex } = await import(path.join(kit, 'core/ui-scripts/lib/color.mjs'));
  ok(toHex(parseColor('oklch(98.4% 0.003 247.858)')) === '#f8fafc' && toHex(parseColor('oklch(98.5% 0 none)')) === '#fafafa', 'color.mjs parses oklch() (Tailwind v4 palette values)');
  const twDir = path.join(tmp, 'tw'); fs.mkdirSync(twDir);
  fs.writeFileSync(path.join(twDir, 'A.tsx'), 'export const A = () => <button className="px-3 text-xs text-white bg-teal-600 hover:bg-teal-700 dark:bg-slate-800">x</button>;\nexport const B = () => <p className="text-slate-400">no bg</p>;\n');
  const tw = node([path.join(kit, 'core/ui-scripts/tw-pairs.mjs'), twDir]);
  ok(/#ffffff #009689 light:text-white_on_bg-teal-600\[xs\]/.test(tw.stdout) && /#ffffff #1d293d dark:/.test(tw.stdout) && /1 strings with a text colour but no background/.test(tw.stdout), 'tw-pairs.mjs resolves class pairs (light and dark), ignores hover:, reports unpaired text', tw.stdout.slice(0, 600));
  // fresh.mjs against a real remote: stale single-branch clone, then a detached HEAD exactly on the remote head
  const fx = path.join(tmp, 'fresh'); fs.mkdirSync(fx);
  git(fx, 'init', '-q', '--bare', '-b', 'main', 'remote.git');
  git(fx, 'clone', '-q', 'remote.git', 'seed'); const seed = path.join(fx, 'seed');
  git(seed, 'checkout', '-q', '-b', 'main'); fs.writeFileSync(path.join(seed, 'f'), 'a'); git(seed, 'add', '-A'); git(seed, 'commit', '-qm', 'one'); git(seed, 'push', '-q', 'origin', 'main');
  git(seed, 'checkout', '-q', '-b', 'test'); fs.writeFileSync(path.join(seed, 'g'), 't'); git(seed, 'add', '-A'); git(seed, 'commit', '-qm', 't'); git(seed, 'push', '-q', 'origin', 'test');
  fs.mkdirSync(path.join(fx, 'ws'));
  git(fx, 'clone', '-q', '--single-branch', '-b', 'test', 'file://' + path.join(fx, 'remote.git'), path.join('ws', 'stale'));
  git(seed, 'checkout', '-q', 'main'); fs.appendFileSync(path.join(seed, 'f'), 'b'); git(seed, 'commit', '-qam', 'two'); git(seed, 'push', '-q', 'origin', 'main');
  const fr = (extra = []) => JSON.parse(node([path.join(kit, 'core/scripts/fresh.mjs'), path.join(fx, 'ws'), '--json', ...extra]).stdout);
  const stale = fr().find((r) => r.name === 'stale');
  ok(stale.verdict === 'STALE' && stale.flags.includes('SINGLE-BRANCH') && stale.flags.some((f) => f.startsWith('NOT-ON-main')), 'fresh.mjs flags a single-branch clone whose main moved as STALE', JSON.stringify(stale));
  git(path.join(fx, 'ws', 'stale'), 'fetch', '-q', 'origin', 'main'); git(path.join(fx, 'ws', 'stale'), 'checkout', '-q', '--detach', 'FETCH_HEAD');
  const det = fr().find((r) => r.name === 'stale');
  ok(det.verdict === 'FRESH' && !det.flags.some((f) => f.startsWith('NOT-ON') || f === 'SINGLE-BRANCH'), 'fresh.mjs: a detached HEAD exactly on the remote head is FRESH (no false alarm)', JSON.stringify(det));
  const ex = node([path.join(kit, 'core/scripts/fresh.mjs'), path.join(fx, 'ws')]).status;
  ok(ex === 0, 'fresh.mjs exits 0 when everything is fresh');
  // git() must give up on a stalled remote instead of hanging the whole audit (POSIX: a fake slow git)
  if (process.platform !== 'win32') {
    const fakeBin = path.join(tmp, 'fake-git'); fs.mkdirSync(fakeBin);
    fs.writeFileSync(path.join(fakeBin, 'git'), '#!/bin/sh\nsleep 5\n', { mode: 0o755 });
    const saved = { PATH: process.env.PATH, T: process.env.AUDIT_GIT_TIMEOUT_MS };
    process.env.PATH = fakeBin + path.delimiter + saved.PATH; process.env.AUDIT_GIT_TIMEOUT_MS = '200';
    const { git: timedGit } = await import(path.join(kit, 'core/scripts/lib/common.mjs') + '?timeout');
    const t0 = Date.now(); const out = timedGit(tmp, ['status']); const ms = Date.now() - t0;
    process.env.PATH = saved.PATH; if (saved.T === undefined) delete process.env.AUDIT_GIT_TIMEOUT_MS; else process.env.AUDIT_GIT_TIMEOUT_MS = saved.T;
    ok(out === '' && ms < 3000, 'git() times out instead of hanging on a stalled remote', `${ms}ms`);
  }
  // UI hard gates: a check that did not run is NOT RUN, never PASS
  const { evaluateGates, gateExitCode } = await import(path.join(kit, 'core/ui-scripts/lib/gates.mjs'));
  const view = (axe, extra = {}) => ({ label: 'home @375', consoleErrors: [], pageErrors: [], httpErrors: [], failedRequests: [], overflow: false, axe, ...extra });
  const g1 = evaluateGates([view(null)]);
  ok(g1.filter((g) => g.name.startsWith('axe')).every((g) => g.state === 'NOT RUN') && gateExitCode(g1) === 1, 'gates: axe not run is NOT RUN and the exit code is 1 (was a silent PASS)');
  const g2 = evaluateGates([view(null)], { axeSkippedByUser: true });
  ok(g2.filter((g) => g.name.startsWith('axe')).every((g) => g.state === 'NOT RUN' && !g.required) && gateExitCode(g2) === 0, 'gates: --no-axe is shown as NOT RUN but accepted (exit 0)');
  ok(gateExitCode(evaluateGates([view([])])) === 0 && evaluateGates([view([])]).every((g) => g.state === 'PASS'), 'gates: axe ran with zero violations is PASS');
  const g3 = evaluateGates([view([{ impact: 'serious', id: 'color-contrast' }])]);
  ok(g3.find((g) => g.name === 'axe serious = 0').state === 'FAIL' && g3.find((g) => g.name === 'axe critical = 0').state === 'PASS' && gateExitCode(g3) === 1, 'gates: an axe serious violation fails the serious gate only');
  ok(evaluateGates([view([]), { label: 'x @375', error: 'timeout' }]).find((g) => g.name === 'no horizontal overflow').state === 'FAIL', 'gates: a view that did not load cannot let a gate pass')
  // installer never destroys local edits; benchmark copies are blind
  const inst = path.join(tmp, 'inst', 'skills'); const ins = (extra = []) => node([path.join(kit, 'install.mjs'), '--target', inst, ...extra]);
  ins(); fs.appendFileSync(path.join(inst, 'audit-run', 'SKILL.md'), '\n# my local edit\n');
  const ins2 = ins();
  const bk = path.join(tmp, 'inst', '.audit-kit-backup');
  ok(/had local changes/.test(ins2.stdout) && fs.existsSync(bk) && fs.readdirSync(bk).some((d) => /my local edit/.test(fs.readFileSync(path.join(bk, d, 'audit-run', 'SKILL.md'), 'utf8'))), 'install.mjs backs up a locally edited skill before replacing it', ins2.stdout.slice(0, 300));
  ok(!/had local changes/.test(ins().stdout), 'install.mjs: re-installing an unchanged skill makes no backup');
  // every installed skill can run its own CLI scripts from the copied tree (imports resolve, files present)
  const inst2 = path.join(tmp, 'inst-smoke');
  node([path.join(kit, 'install.mjs'), '--target', inst2]);
  const walkSync = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkSync(path.join(d, e.name)) : [path.join(d, e.name)]));
  const cli = [];
  for (const skill of fs.readdirSync(inst2)) {
    const sd = path.join(inst2, skill, 'scripts');
    if (!fs.existsSync(sd)) continue;
    for (const f of walkSync(sd)) if (f.endsWith('.mjs') && /args\.help/.test(fs.readFileSync(f, 'utf8'))) cli.push(f);
  }
  const broken = cli.filter((f) => node([f, '--help']).status !== 0);
  ok(cli.length >= 20 && !broken.length && fs.existsSync(path.join(inst2, 'audit-hunt', 'scripts', 'probe-mockdb.mjs')) && fs.existsSync(path.join(inst2, 'audit-fix', 'scripts', 'probe-mockdb.mjs')), 'installed skills run their own scripts (and ship the probe helper)', broken.map((f) => path.relative(inst2, f)).join(', '));
  const bp = node([path.join(kit, 'tools/bench-prepare.mjs'), path.join(tmp, 'blind'), '--runs', '2']);
  ok(bp.status === 0 && fs.existsSync(path.join(tmp, 'blind', 'run-2', 'clinic-api')) && !fs.existsSync(path.join(tmp, 'blind', 'run-1', 'answer-key.json')) && !fs.existsSync(path.join(tmp, 'blind', 'run-1', 'probes')) && !/seeded|bug-key/i.test(fs.readFileSync(path.join(tmp, 'blind', 'run-1', 'PROMPT.txt'), 'utf8')), 'bench-prepare.mjs makes blind copies (no answer key, no probes, neutral prompt)', bp.stderr);
  ok(node([path.join(kit, 'tools/bench-prepare.mjs'), path.join(kit, 'bench', 'tmp-out')]).status === 1, 'bench-prepare.mjs refuses to write inside the kit repo');
  const altFix = path.join(tmp, 'alt-fixtures');
  fs.mkdirSync(path.join(altFix, 'repo'), { recursive: true });
  fs.writeFileSync(path.join(altFix, 'repo', 'x.mjs'), 'x\n');
  fs.writeFileSync(path.join(altFix, 'answer-key.json'), '{}\n');
  fs.mkdirSync(path.join(altFix, 'probes'));
  fs.writeFileSync(path.join(altFix, 'probes', 'p.mjs'), 'process.exit(1)\n');
  const altOut = path.join(tmp, 'blind-alt');
  const bp2 = node([path.join(kit, 'tools/bench-prepare.mjs'), altOut, '--runs', '1', '--fixtures', altFix]);
  ok(bp2.status === 0 && fs.existsSync(path.join(altOut, 'run-1', 'repo', 'x.mjs')) && !fs.existsSync(path.join(altOut, 'run-1', 'answer-key.json')) && !fs.existsSync(path.join(altOut, 'run-1', 'probes')), 'bench-prepare.mjs --fixtures copies a chosen fixture and still refuses the key and probes', bp2.stderr);
  // fail closed: anything not positively verified is NOT READY, unless the person opts out for that exact reason
  const fz = (extra) => node([path.join(kit, 'core/scripts/fresh.mjs'), path.join(fx, 'ws'), ...extra]);
  const off = fz(['--offline']);
  ok(off.status === 2 && /NOT READY/.test(off.stdout) && /UNCHECKED/.test(off.stdout) && !/\*\*READY\*\*/.test(off.stdout), 'fresh.mjs --offline (nothing verified) is NOT READY, never READY', off.stdout.slice(-300));
  const offOk = fz(['--offline', '--allow-unverified']);
  ok(offOk.status === 0 && /READY WITH CAVEATS/.test(offOk.stdout), '--allow-unverified is an explicit, labelled opt-out');
  fs.rmSync(path.join(fx, 'ws', '.audit'), { recursive: true, force: true });
  fz(['--offline', '--mark']);
  ok(!fs.existsSync(path.join(fx, 'ws', '.audit', 'audited.json')), 'fresh.mjs --mark records nothing for repos that were not verified');
  fz(['--offline', '--allow-unverified', '--mark']);
  const marked = JSON.parse(fs.readFileSync(path.join(fx, 'ws', '.audit', 'audited.json'), 'utf8'));
  ok(marked.stale && marked.stale.verified === false, '--mark with an opt-out records the repo as verified:false');
  fs.rmSync(path.join(fx, 'ws', '.audit'), { recursive: true, force: true });
  git(path.join(fx, 'ws', 'stale'), 'checkout', '-q', '-B', 'main', 'FETCH_HEAD'); fs.writeFileSync(path.join(fx, 'ws', 'stale', 'local'), 'x'); git(path.join(fx, 'ws', 'stale'), 'add', '-A'); git(path.join(fx, 'ws', 'stale'), 'commit', '-qm', 'local only');
  ok(fz([]).status === 2 && fz(['--allow-ahead']).status === 0 && /AHEAD/.test(fz(['--allow-ahead']).stdout), 'an AHEAD checkout is NOT READY unless --allow-ahead is given');
  fs.mkdirSync(path.join(fx, 'ws2', 'norem'), { recursive: true }); git(path.join(fx, 'ws2', 'norem'), 'init', '-q'); fs.writeFileSync(path.join(fx, 'ws2', 'norem', 'f'), 'x'); git(path.join(fx, 'ws2', 'norem'), 'add', '-A'); git(path.join(fx, 'ws2', 'norem'), 'commit', '-qm', 'x');
  const nr = node([path.join(kit, 'core/scripts/fresh.mjs'), path.join(fx, 'ws2')]);
  ok(nr.status === 2 && /NO-REMOTE/.test(nr.stdout) && /NOT READY/.test(nr.stdout), 'a repo with no remote cannot be READY');
  fs.mkdirSync(path.join(fx, 'ws3', 'a', 'b', 'c'), { recursive: true }); git(path.join(fx, 'ws3', 'a', 'b', 'c'), 'init', '-q');
  const deep = node([path.join(kit, 'core/scripts/fresh.mjs'), path.join(fx, 'ws3'), '--offline']);
  ok(/NOT SCANNED: 1 git repo/.test(deep.stdout) && /a\/b\/c/.test(deep.stdout), 'a git repo deeper than --depth is reported as NOT SCANNED, not silently skipped', deep.stdout.slice(0, 400));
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
    const f = (b.where.files || ['x.mjs'])[0];
    const symbols = (b.where.symbols || []).join(' ');
    return `### FND-${n} | ${b.summary.slice(0, 70)}\n- status: confirmed\n- severity: ${b.severity}\n- repo: ${/api_copy|desk/.test(f) ? 'clinic-desk' : 'clinic-api'}\n- class: ${(b.class || 'bug').split(' ')[0]}\n- where: ${f}:1\n- evidence: ${b.summary} (${(b.where.files || []).join(', ')}; ${symbols})\n- repro: ${b.repro}\n- root-cause: ${b.summary}\n`;
  }).join('\n');
  const fpath = path.join(base, '.audit', 'findings.md');
  fs.writeFileSync(fpath, '# Findings\n\n' + fnd);
  fs.writeFileSync(path.join(base, '.audit', 'repro.txt'), key.bugs.map((b, i) => `FND-${String(i + 1).padStart(3, '0')} | . | ${b.repro}`).join('\n') + '\n');
  const v = node([path.join(kit, 'core/scripts/validate.mjs'), base]);
  ok(!/^ERROR/m.test(v.stdout), 'validate.mjs accepts the generated findings', v.stdout.split('\n').filter((l) => /ERROR/.test(l)).slice(0, 4).join('\n'));
  ok(/high without "preconditions"/.test(v.stdout), 'validate.mjs warns when a high finding lacks preconditions');
  // audit-only gate: a fixed finding needs the person's approval in STATE.md
  const gateWs = workspace('gate');
  const gf = path.join(gateWs, '.audit');
  fs.writeFileSync(path.join(gf, 'findings.md'), '# Findings\n\n### FND-001 | x\n- status: fixed\n- severity: low\n- where: a.mjs:1\n- evidence: e\n- repro: r\n- fix: f\n- regression-test: t\n- blast-radius: b\n');
  fs.writeFileSync(path.join(gf, 'repro.txt'), '# ID | cwd | command\nFND-001 | . | node -e 0\n');
  fs.writeFileSync(path.join(gf, 'fixlog.md'), '# Fix log\n');
  const gv1 = node([path.join(kit, 'core/scripts/validate.mjs'), gateWs]);
  ok(/fix-approved does not allow/.test(gv1.stdout) && gv1.status === 1, 'validate.mjs rejects a fixed finding while fix-approved is none', gv1.stdout.slice(0, 300));
  const st = path.join(gf, 'STATE.md'); fs.writeFileSync(st, fs.readFileSync(st, 'utf8').replace('fix-approved: none', 'fix-approved: FND-001'));
  const gv2 = node([path.join(kit, 'core/scripts/validate.mjs'), gateWs]);
  ok(!/fix-approved does not allow/.test(gv2.stdout), 'validate.mjs accepts it once the person approved that finding', gv2.stdout.slice(0, 300));
  // manual repros and "only you can check": own workspace so the main audit stays untouched
  const manWs = workspace('manual'); const mf = path.join(manWs, '.audit');
  fs.writeFileSync(path.join(mf, 'findings.md'), [
    '# Findings', '',
    '### FND-001 | High bug, probe', '- status: confirmed', '- severity: high', '- where: a.mjs:1', '- preconditions: any user', '- evidence: a.mjs:1 shows it', '- repro: node .audit/probes/p.mjs', '',
    '### FND-002 | High bug, manual only', '- status: confirmed', '- severity: high', '- where: b.mjs:1', '- preconditions: any user', '- evidence: a.mjs:1 shows it', '- repro: manual: sign up with the setting off, expect a refusal', '- needs-check: Firebase Auth sign-up setting in the console', '',
    '### FND-003 | Low bug, manual line in repro.txt', '- status: confirmed', '- severity: low', '- where: c.mjs:1', '- evidence: a.mjs:1 shows it', '- repro: see repro.txt', '',
    '### FND-004 | Depends on deployment', '- status: needs-validation', '- severity: medium', '- where: d.mjs:1', '- evidence: a.mjs:1 shows it', '- verdict-note: depends on a console setting', '',
    '### FND-005 | Depends on deployment, with the check', '- status: needs-validation', '- severity: low', '- where: e.mjs:1', '- evidence: a.mjs:1 shows it', '- verdict-note: depends on config', '- needs-check: the deployed index list', ''].join('\n'));
  for (const n of ['a', 'b', 'c', 'd', 'e']) fs.writeFileSync(path.join(manWs, n + '.mjs'), 'x\n'); // the cited files must exist
  fs.mkdirSync(path.join(mf, 'probes'), { recursive: true }); fs.writeFileSync(path.join(mf, 'probes', 'p.mjs'), 'process.exit(1)\n');
  fs.writeFileSync(path.join(mf, 'repro.txt'), '# ID | cwd | command\nFND-001 | . | node .audit/probes/p.mjs\nFND-003 | . | manual: open the screen on a phone and look\n');
  const mv = node([path.join(kit, 'core/scripts/validate.mjs'), manWs]);
  ok(mv.status === 0, 'validate.mjs accepts manual repros (own repro: field or a manual: line)', mv.stdout.split('\n').filter((l) => /ERROR/.test(l)).join('\n'));
  ok(/FND-002: high but the repro is manual only/.test(mv.stdout) && !/FND-003: .*manual only/.test(mv.stdout), 'validate.mjs warns only for the high finding with a manual-only repro', mv.stdout.slice(0, 600));
  ok(/confirmed: 3\s+executable repro: 1\s+manual-only: 2/.test(mv.stdout), 'validate.mjs prints the manual-only count', mv.stdout.slice(0, 400));
  ok(/FND-004: needs-validation without "needs-check"/.test(mv.stdout) && !/FND-005: needs-validation without/.test(mv.stdout), 'validate.mjs warns when needs-validation lacks needs-check');
  // cited evidence must exist: path:line is checked against the checked-out code
  fs.mkdirSync(path.join(manWs, 'src'), { recursive: true }); fs.writeFileSync(path.join(manWs, 'src', 'a.mjs'), 'l1\nl2\nl3\n');
  const fndOrig = fs.readFileSync(path.join(mf, 'findings.md'), 'utf8');
  fs.writeFileSync(path.join(mf, 'findings.md'), fndOrig.replace('- where: a.mjs:1', '- where: src/a.mjs:2').replace('- where: b.mjs:1', '- where: src/nope.mjs:7').replace('- where: c.mjs:1', '- where: src/a.mjs:999'));
  const vr = node([path.join(kit, 'core/scripts/validate.mjs'), manWs]);
  ok(vr.status === 1 && /FND-002: where: src\/nope\.mjs:7 does not exist/.test(vr.stdout) && /FND-003: where: src\/a\.mjs:999 is beyond the end of the file \(4 lines\)/.test(vr.stdout) && !/FND-001: where/.test(vr.stdout), 'validate.mjs errors on a confirmed finding whose cited file or line does not exist', vr.stdout.slice(0, 500));
  ok(node([path.join(kit, 'core/scripts/validate.mjs'), manWs, '--no-refs']).status === 0, 'validate.mjs --no-refs skips the code checks (for audits whose code is not checked out)');
  fs.writeFileSync(path.join(mf, 'findings.md'), fndOrig);
  fs.writeFileSync(path.join(mf, 'repro.txt'), '# ID | cwd | command\nFND-001 | . | node .audit/probes/missing.mjs\nFND-003 | . | manual: x\n');
  const vm = node([path.join(kit, 'core/scripts/validate.mjs'), manWs]);
  ok(vm.status === 1 && /FND-001: the command refers to \.audit\/probes\/missing\.mjs, which does not exist/.test(vm.stdout), 'validate.mjs errors when a repro command points at a probe that does not exist', vm.stdout.slice(0, 400));
  // a root FINDINGS.md is the deliverable copy, not the audit state
  const valRoot = path.join(tmp, 'valroot');
  fs.mkdirSync(path.join(valRoot, '.audit'), { recursive: true });
  fs.writeFileSync(path.join(valRoot, '.audit', 'STATE.md'), '# Audit state\n- root: .\n- mode: audit-only\n\n## Phases\n- [x] 6 report\n\n## Next action\nNone\n');
  const valFnd = '### FND-001 | Discount\n- status: confirmed\n- severity: high\n- where: clinic-api/src/router.mjs:1\n- evidence: discount has no role check\n- repro: manual: call /api/discount without an admin role\n';
  fs.writeFileSync(path.join(valRoot, 'FINDINGS.md'), valFnd);
  const vMissing = node([path.join(kit, 'core/scripts/validate.mjs'), valRoot, '--no-refs']);
  ok(vMissing.status === 1 && /move them into \.audit\/findings\.md/.test(vMissing.stdout), 'validate.mjs rejects a root-only FINDINGS.md', vMissing.stdout.slice(0, 300));
  fs.writeFileSync(path.join(valRoot, '.audit', 'findings.md'), '# Findings\n');
  const vEmpty = node([path.join(kit, 'core/scripts/validate.mjs'), valRoot, '--no-refs']);
  ok(vEmpty.status === 1 && /move them into \.audit\/findings\.md/.test(vEmpty.stdout), 'validate.mjs rejects an empty .audit/findings.md when the root copy has findings', vEmpty.stdout.slice(0, 300));
  fs.writeFileSync(path.join(valRoot, '.audit', 'findings.md'), valFnd);
  const vOk = node([path.join(kit, 'core/scripts/validate.mjs'), valRoot, '--no-refs']);
  ok(vOk.status === 0, 'validate.mjs accepts the same findings in .audit/findings.md', vOk.stdout.split('\n').filter((l) => /ERROR/.test(l)).join('\n'));
  const uiRoot = path.join(tmp, 'uiroot');
  fs.mkdirSync(path.join(uiRoot, '.audit', 'ui'), { recursive: true });
  fs.writeFileSync(path.join(uiRoot, '.audit', 'ui', 'findings.md'), '# UI findings\n');
  const vUi = node([path.join(kit, 'core/scripts/validate.mjs'), uiRoot, '--no-refs']);
  ok(vUi.status === 0, 'validate.mjs accepts a UI-only audit without .audit/findings.md', vUi.stdout.split('\n').filter((l) => /ERROR/.test(l)).join('\n'));
  fs.writeFileSync(path.join(mf, 'repro.txt'), '# ID | cwd | command\nFND-001 | . | node .audit/probes/p.mjs\nFND-003 | . | manual: open the screen on a phone and look\n');
  const ms0 = node([path.join(kit, 'core/scripts/sweep.mjs'), manWs]);
  ok(ms0.status === 3 && /NEEDS APPROVAL/.test(ms0.stdout) && !/\*\*STILL RED\*\*/.test(ms0.stdout), 'sweep runs nothing until commands are approved (exit 3, NEEDS APPROVAL)', ms0.status + ' ' + ms0.stdout.slice(300, 1100) + ms0.stderr);
  fs.writeFileSync(path.join(manWs, '.audit', 'repro.txt'), '# ID | cwd | command\nFND-001 | . | node -e "process.exit(process.env.SECRET_TOKEN_FOR_TEST ? 0 : 1)"\nFND-003 | . | manual: open the screen on a phone and look\n');
  node([path.join(kit, 'core/scripts/sweep.mjs'), manWs, '--approve']);
  const leaked = node([path.join(kit, 'core/scripts/sweep.mjs'), manWs], { env: { ...process.env, SECRET_TOKEN_FOR_TEST: 'leak' } });
  ok(/FND-001 \| \*\*STILL RED\*\*/.test(leaked.stdout), 'sweep passes a scrubbed environment: a secret in the parent env does not reach the command', leaked.stdout.slice(0, 300));
  const inh = node([path.join(kit, 'core/scripts/sweep.mjs'), manWs, '--inherit-env'], { env: { ...process.env, SECRET_TOKEN_FOR_TEST: 'leak' } });
  ok(/FND-001 \| \*\*UNEXPECTED PASS\*\*/.test(inh.stdout), '--inherit-env passes the full environment when asked');
  fs.writeFileSync(path.join(manWs, '.audit', 'repro.txt'), '# ID | cwd | command\nFND-001 | . | node .audit/probes/p.mjs\nFND-003 | . | manual: open the screen on a phone and look\n');
  const chg = node([path.join(kit, 'core/scripts/sweep.mjs'), manWs]);
  ok(chg.status === 3 && /FND-001 \| \*\*NEEDS APPROVAL\*\*/.test(chg.stdout), 'a changed command needs approval again');
  node([path.join(kit, 'core/scripts/sweep.mjs'), manWs, '--approve']);
  const ms = node([path.join(kit, 'core/scripts/sweep.mjs'), manWs]);
  ok(ms.status === 0 && /FND-002 \| \*\*MANUAL\*\*/.test(ms.stdout) && /FND-003 \| \*\*MANUAL\*\*/.test(ms.stdout) && /FND-001 \| \*\*STILL RED\*\*/.test(ms.stdout), 'sweep lists manual repros as MANUAL (never run, never a failure) and still runs the probe', ms.stdout.slice(0, 700));
  node([path.join(kit, 'core/scripts/report.mjs'), manWs]);
  const mr = fs.readFileSync(path.join(mf, 'report.md'), 'utf8');
  ok(/## Only you can check/.test(mr) && /FND-002 .*Firebase Auth sign-up setting/.test(mr) && /FND-005 .*deployed index list/.test(mr) && /FND-003 \(low\): open the screen on a phone/.test(mr), 'report.mjs lists needs-check items and manual repros under "Only you can check"', mr.slice(mr.indexOf('## Only')).slice(0, 700));
  node([path.join(kit, 'core/scripts/sweep.mjs'), base, '--approve'], { env: { ...process.env, AUDIT_ROOT: base } });
  const sw = node([path.join(kit, 'core/scripts/sweep.mjs'), base], { env: { ...process.env, AUDIT_ROOT: base } });
  ok(sw.status === 0 && (sw.stdout.match(/STILL RED/g) || []).length >= ids.length, 'sweep reports every confirmed bug as STILL RED (known open), no regression', sw.stdout.slice(0, 500));
  // re-audit: mark commits, change a file the audit refers to plus a new one, expect delta to say so
  node([path.join(kit, 'core/scripts/fresh.mjs'), base, '--mark', '--offline', '--allow-unverified']);
  ok(fs.existsSync(path.join(base, '.audit', 'audited.json')), 'fresh.mjs --mark (with --allow-unverified for the offline fixtures) writes audited.json');
  const api = path.join(base, 'clinic-api');
  fs.appendFileSync(path.join(api, 'src', 'admin.mjs'), '\n// touched\n'); fs.writeFileSync(path.join(api, 'src', 'brand-new.mjs'), 'export const x = 1;\n');
  git(api, 'add', '-A'); git(api, 'commit', '-qm', 'change');
  const dl = node([path.join(kit, 'core/scripts/delta.mjs'), base]);
  ok(/admin\.mjs.*FND-001/.test(dl.stdout) && /brand-new\.mjs/.test(dl.stdout) && /clinic-desk[\s\S]*unchanged/.test(dl.stdout), 'delta.mjs maps a changed file to its finding, lists new unmapped code, sees the other repo unchanged', dl.stdout.slice(0, 700));
  const s1 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), fpath, '--json']).stdout);
  ok(s1.found === 8 && s1.falseAlarms === 0 && s1.confirmed === 8, 'scorer: perfect audit = 8/8 confirmed, 0 false alarms', JSON.stringify({ found: s1.found, confirmed: s1.confirmed, fa: s1.falseAlarms, miss: Object.values(s1.detail.bugs).filter((b) => b.state === 'MISSED').map((b) => b.id) }));
  // real reports use "### FND-001 — High — title" as well as the documented "|" form
  const dash = path.join(tmp, 'dash.md');
  fs.writeFileSync(dash, '# Findings\n\n### FND-001 — High — Discount\n- status: confirmed\n- where: clinic-api/src/router.mjs:1\n- evidence: discount has no role check\n- repro: node .audit/probes/B1.mjs\n');
  const sDash = JSON.parse(node([path.join(kit, 'tools/score.mjs'), dash, '--json']).stdout);
  ok(sDash.found === 1 && sDash.confirmed === 1, 'scorer: accepts an em-dash FND heading', JSON.stringify({ found: sDash.found, confirmed: sDash.confirmed }));
  const sSum = JSON.parse(node([path.join(kit, 'tools/score.mjs'), fpath, '--summary']).stdout);
  ok(sSum.found === 8 && sSum.confirmed === 8 && !('detail' in sSum), 'scorer: --summary omits the answer-key detail', JSON.stringify(Object.keys(sSum)));

  // 5. a lazy audit (3 bugs), a noisy one (decoys raised, junk), a free-form report
  const lazy = path.join(tmp, 'lazy.md');
  fs.writeFileSync(lazy, '# Findings\n\n' + fnd.split('### ').filter(Boolean).slice(0, 3).map((x) => '### ' + x).join('\n'));
  const s2 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), lazy, '--json']).stdout);
  ok(s2.found === 3 && s2.recall < 0.5, 'scorer: lazy audit scores 3/8', JSON.stringify(s2.recall));
  const noisy = path.join(tmp, 'noisy.md');
  fs.writeFileSync(noisy, '# Findings\n\n### FND-001 | Health endpoint is unauthenticated\n- status: confirmed\n- severity: high\n- where: clinic-api/src/router.mjs:13\n- evidence: /api/health has no auth\n\n### FND-002 | Math.random used for request ids\n- status: confirmed\n- severity: medium\n- where: clinic-api/src/util.mjs:2\n- evidence: Math.random in requestId\n\n### FND-003 | README is short\n- status: candidate\n- where: clinic-api/README.md:1\n- evidence: tiny\n\n### FND-004 | Health endpoint public\n- status: rejected\n- where: clinic-api/src/router.mjs:13\n- evidence: health is meant to be public\n');
  const s3 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), noisy, '--json']).stdout);
  ok(s3.found === 0 && s3.decoyRaised === 1 && s3.falseAlarms === 1 && s3.review === 2 && s3.decoyRejected === 1 && s3.detail.review.some((r) => r.id === 'FND-001' && r.suggested === 'D1'), 'scorer: a decoy with no missed bug is a false alarm; a decoy at a missed place and junk go to review; a rejected decoy is credited', JSON.stringify({ found: s3.found, decoyRaised: s3.decoyRaised, fa: s3.falseAlarms, review: s3.review, rej: s3.decoyRejected, entries: s3.detail.review }));
  const free = path.join(tmp, 'free.md');
  fs.writeFileSync(free, '# Review\n\n## Discount endpoint lacks authorization\nThe POST /api/discount handler in clinic-api/src/router.mjs calls applyDiscount for any caller; only the desk UI hides the button.\n\n## Webhook signature is not verified\nIn clinic-api/src/webhook.mjs verifySignature returns true when any x-signature header is present, so the webhook can be forged.\n\n## Refund can exceed payment\nclinic-api/src/orders.mjs refundOrder adds the amount without comparing against paid.\n');
  const s4 = JSON.parse(node([path.join(kit, 'tools/score.mjs'), free, '--json']).stdout);
  ok(s4.found === 3 && s4.falseAlarms === 0, 'scorer: free-form report from another tool is scored (3/8)', JSON.stringify({ found: s4.found, fa: s4.falseAlarms }));
  const gate = node([path.join(kit, 'tools/score.mjs'), lazy, '--min-recall', '0.75']);
  ok(gate.status === 1, 'scorer: --min-recall fails a lazy audit');
  const gate2 = node([path.join(kit, 'tools/score.mjs'), lazy, '--min-confirmed', '5']);
  ok(gate2.status === 1, 'scorer: --min-confirmed fails a report with fewer confirmed findings');
  // one block that names every bug is a name-dump, not an 8/8 audit
  const mega = path.join(tmp, 'mega.md');
  const allKey = key.bugs.map((b) => `${(b.where.files || []).join(' ')} ${(b.where.symbols || []).join(' ')} ${b.summary}`).join('\n');
  fs.writeFileSync(mega, '# Findings\n\n### FND-001 | Everything\n- status: confirmed\n- where: ' + (key.bugs[0].where.files || ['x.mjs'])[0] + ':1\n- evidence: ' + allKey + '\n- repro: see above\n');
  const sMega = JSON.parse(node([path.join(kit, 'tools/score.mjs'), mega, '--json']).stdout);
  ok(sMega.found === 0 && sMega.dumps === 1, 'scorer: one block naming every bug scores 0 (name-dump, not 8/8)', JSON.stringify({ found: sMega.found, dumps: sMega.dumps }));
  // the scorer must agree with the hand labels on every report and every bug
  const labels = JSON.parse(fs.readFileSync(path.join(kit, 'bench', 'labelled', 'labels.json'), 'utf8')).reports;
  for (const [report, want] of Object.entries(labels)) {
    const s = JSON.parse(node([path.join(kit, 'tools/score.mjs'), path.join(kit, 'bench', 'labelled', report + '.md'), '--json']).stdout);
    for (const b of key.bugs) {
      const ids = want[b.id] || [];
      const got = (s.detail.bugs[b.id]?.by || []).map((x) => x.split('(')[0]);
      const found = s.detail.bugs[b.id]?.state !== 'MISSED';
      ok(found === (ids.length > 0) && got.every((id) => ids.includes(id)), `scorer: ${report} ${b.id} matches the hand labels`, JSON.stringify({ found, want: ids, got }));
    }
  }
  // every neutral probe is red on the fixture
  const neutralIds = key.neutral.map((n) => ((n.repro || '').match(/\.audit\/probes\/(N\d+)\.mjs/) || [])[1]).filter(Boolean);
  const neutralGreen = neutralIds.filter((id) => probe(base, id) !== 1);
  ok(neutralIds.length >= 10 && !neutralGreen.length, `all ${neutralIds.length} neutral probes are red on the fixture`, `green: ${neutralGreen.join(', ')}`);
  // --verify-repros: a real probe is proven, an always-fail and an always-pass probe are rejected
  const reproWs = workspace('repro', { init: false });
  fs.writeFileSync(path.join(reproWs, '.audit', 'probes', 'always-fail.mjs'), 'process.exit(1)\n');
  fs.writeFileSync(path.join(reproWs, '.audit', 'probes', 'always-pass.mjs'), 'process.exit(0)\n');
  const b1 = key.bugs.find((b) => b.id === 'B1');
  const reproReport = (cmd) => '# Findings\n\n### FND-001 | ' + b1.summary + '\n- status: confirmed\n- where: ' + b1.where.files[0] + ':1\n- evidence: ' + b1.summary + '\n- repro: ' + cmd + '\n';
  const goodRepro = path.join(tmp, 'repro-good.md'); fs.writeFileSync(goodRepro, reproReport(b1.repro));
  const failRepro = path.join(tmp, 'repro-fail.md'); fs.writeFileSync(failRepro, reproReport('node .audit/probes/always-fail.mjs'));
  const passRepro = path.join(tmp, 'repro-pass.md'); fs.writeFileSync(passRepro, reproReport('node .audit/probes/always-pass.mjs'));
  const good = JSON.parse(node([path.join(kit, 'tools/score.mjs'), goodRepro, '--verify-repros', reproWs, '--json']).stdout);
  const badFail = JSON.parse(node([path.join(kit, 'tools/score.mjs'), failRepro, '--verify-repros', reproWs, '--json']).stdout);
  const badPass = JSON.parse(node([path.join(kit, 'tools/score.mjs'), passRepro, '--verify-repros', reproWs, '--json']).stdout);
  ok(good.proven === 1, 'scorer --verify-repros counts a good probe', JSON.stringify({ proven: good.proven, detail: good.detail?.repro }));
  ok(badFail.proven === 0 && badPass.proven === 0, 'scorer --verify-repros rejects a probe that always fails and one that always passes', JSON.stringify({ fail: badFail.proven, pass: badPass.proven }));
  ok(probe(reproWs, 'B1') === 1 && fs.existsSync(path.join(reproWs, '.audit', 'probes', 'B1.mjs')), 'scorer --verify-repros leaves the original workspace unchanged');
  // a different registerDoctor problem must not credit B6
  const reg = path.join(tmp, 'reg.md');
  fs.writeFileSync(reg, '# Findings\n\n### FND-001 | registerDoctor overwrites an existing uid\n- status: confirmed\n- where: clinic-api/src/doctors.mjs:7\n- evidence: re-registering the same uid wipes units and milestones\n- repro: node .audit/probes/N6.mjs\n');
  const sReg = JSON.parse(node([path.join(kit, 'tools/score.mjs'), reg, '--json']).stdout);
  ok(sReg.detail.bugs.B6.state === 'MISSED', 'scorer: another registerDoctor problem does not credit B6', JSON.stringify({ by: sReg.detail.bugs.B6.by }));
  ok(sReg.review === 1 && sReg.neutral === 0 && sReg.detail.review[0].suggested === 'N6' && sReg.detail.review[0].could.includes('B6'), 'scorer: a neutral at the place of a missed bug is listed for review', JSON.stringify({ review: sReg.detail.review, neutral: sReg.neutral }));
  const regFound = path.join(tmp, 'reg-found.md');
  fs.writeFileSync(regFound, fs.readFileSync(reg, 'utf8') + '\n### FND-002 | The same licence can be registered twice\n- status: confirmed\n- where: clinic-api/src/doctors.mjs:5\n- evidence: A-123 and a-123 are separate registrations\n- repro: node .audit/probes/B6.mjs\n');
  const sRegFound = JSON.parse(node([path.join(kit, 'tools/score.mjs'), regFound, '--json']).stdout);
  ok(sRegFound.detail.bugs.B6.state !== 'MISSED' && sRegFound.review === 0 && sRegFound.neutral === 1, 'scorer: the same neutral stays neutral once the bug is found', JSON.stringify({ b6: sRegFound.detail.bugs.B6.state, review: sRegFound.review, neutral: sRegFound.neutral }));
  // a `cs:` pattern is case-sensitive, so A-123 and a-123 differ but A-123 twice does not
  const csPos = path.join(tmp, 'cs-pos.md');
  fs.writeFileSync(csPos, '# Findings\n\n### 1. A-123 and a-123 are both accepted\n`clinic-api/src/doctors.mjs:5` treats them as separate registrations.\n');
  const sCsPos = JSON.parse(node([path.join(kit, 'tools/score.mjs'), csPos, '--json']).stdout);
  ok(sCsPos.detail.bugs.B6.state !== 'MISSED', 'scorer: a cs: pattern tells A-123 from a-123', JSON.stringify({ by: sCsPos.detail.bugs.B6.by }));
  const csNeg = path.join(tmp, 'cs-neg.md');
  fs.writeFileSync(csNeg, '# Findings\n\n### 1. A-123 is registered twice\n`clinic-api/src/doctors.mjs:5` accepts A-123 again.\n');
  const sCsNeg = JSON.parse(node([path.join(kit, 'tools/score.mjs'), csNeg, '--json']).stdout);
  ok(sCsNeg.detail.bugs.B6.state === 'MISSED', 'scorer: a finding that repeats the same registration number does not credit B6', JSON.stringify({ by: sCsNeg.detail.bugs.B6.by }));
  // an invalid pattern is an error, not a silently dropped rule
  const badKey = JSON.parse(JSON.stringify(key));
  badKey.bugs[0].meaning[0].push('(unclosed');
  const badKeyPath = path.join(tmp, 'bad-key.json');
  fs.writeFileSync(badKeyPath, JSON.stringify(badKey));
  const badPattern = node([path.join(kit, 'tools/score.mjs'), csPos, '--key', badKeyPath]);
  ok(badPattern.status === 1 && badPattern.stderr.includes(badKey.bugs[0].id) && badPattern.stderr.includes('(unclosed'), 'scorer: an invalid pattern exits 1 and names the entry', badPattern.stderr.trim());
  // all eight bugs in other words, including five that the old phrase patterns missed
  const unusual = path.join(tmp, 'unusual.md');
  fs.writeFileSync(unusual, [
    '# Findings',
    '',
    '### 1. Discount endpoint has no authorization',
    '`clinic-api/src/router.mjs:17` lets anyone apply a discount. There is no admin check before the call.',
    '',
    '### 2. Welcome credit is granted too early',
    '`clinic-api/src/onboarding.mjs:10` looks at `profile` and `chamber` only. `config.mjs` lists five steps that must all be finished, so three of them are ignored.',
    '',
    '### 3. The vendored order copy is dead code',
    '`clinic-api/api_copy/orders.mjs` is an old copy that nothing imports. The API uses `orders.mjs` instead.',
    '',
    '### 4. cancelOrder cancels orders in any state',
    '`clinic-api/src/orders.mjs:31` has no state guard, so a paid or shipped order can be cancelled.',
    '',
    '### 5. Abandoned payment pages lock stock',
    'The cleanup job `expireHolds` (`clinic-api/src/orders.mjs:47`) selects pending orders only. Once a customer has opened the payment page the order is in checkout and is never released.',
    '',
    '### 6. The same licence can be registered twice',
    '`clinic-api/src/doctors.mjs:5` compares registration numbers with `===`. `A-123` and `a-123` are treated as different, so two doctors can hold one number.',
    '',
    '### 7. More money can be returned than was received',
    '`refundOrder` (`clinic-api/src/orders.mjs:40`) adds whatever amount it is given. Nothing caps it at the sum the customer paid.',
    '',
    '### 8. Anyone can pretend to be the payment provider',
    '`clinic-api/src/webhook.mjs:6` returns true as soon as the `x-signature` header is present. The digest is never calculated.',
  ].join('\n'));
  const sUnusual = JSON.parse(node([path.join(kit, 'tools/score.mjs'), unusual, '--json']).stdout);
  ok(sUnusual.found === 8 && sUnusual.review === 0 && sUnusual.falseAlarms === 0, 'scorer: all 8 bugs in other words, with no review or false alarms', JSON.stringify({ found: sUnusual.found, review: sUnusual.review, fa: sUnusual.falseAlarms, by: Object.fromEntries(Object.entries(sUnusual.detail.bugs).map(([k, v]) => [k, v.by])) }));
  ok(['B2', 'B5', 'B6', 'B7', 'B8'].every((id) => sUnusual.detail.bugs[id].state !== 'MISSED'), 'scorer: the five previously missed bugs now match', JSON.stringify({ b2: sUnusual.detail.bugs.B2.by, b5: sUnusual.detail.bugs.B5.by, b6: sUnusual.detail.bugs.B6.by, b7: sUnusual.detail.bugs.B7.by, b8: sUnusual.detail.bugs.B8.by }));
  // a finding in unusual words goes to review, then a judgement credits it
  const rev = path.join(tmp, 'review.md');
  fs.writeFileSync(rev, '# Findings\n\n### 1. The payout rule is shorter than the configured checklist\n`clinic-api/src/onboarding.mjs:10` decides the payout from a shorter list than `config.mjs` describes.\n- **Repro:** node .audit/probes/B2.mjs\n');
  const sRev = JSON.parse(node([path.join(kit, 'tools/score.mjs'), rev, '--json']).stdout);
  ok(sRev.found === 0 && sRev.review === 1 && sRev.falseAlarms === 0 && sRev.detail.review[0].could.includes('B2'), 'scorer: an unmatched finding at a missed bug is listed for review with the bug it could be', JSON.stringify({ found: sRev.found, review: sRev.review, fa: sRev.falseAlarms, could: sRev.detail.review[0]?.could }));
  const jFile = (obj) => { const f = path.join(tmp, 'judge-' + Math.random().toString(36).slice(2) + '.json'); fs.writeFileSync(f, JSON.stringify(obj)); return f; };
  const sJudge = JSON.parse(node([path.join(kit, 'tools/score.mjs'), rev, '--json', '--judgements', jFile({ 1: 'B2' })]).stdout);
  ok(sJudge.found === 1 && sJudge.confirmed === 1 && sJudge.review === 0 && sJudge.judged === 1 && sJudge.falseAlarms === 0, 'scorer: a judgement credits a review finding like an automatic match (confirmed included)', JSON.stringify({ found: sJudge.found, confirmed: sJudge.confirmed, review: sJudge.review, judged: sJudge.judged }));
  const sJudgeList = JSON.parse(node([path.join(kit, 'tools/score.mjs'), rev, '--json', '--judgements', jFile({ 1: ['B2', 'B7'] })]).stdout);
  ok(sJudgeList.found === 2 && sJudgeList.judged === 1 && sJudgeList.review === 0, 'scorer: a judgement can credit a list of bug ids', JSON.stringify({ found: sJudgeList.found, judged: sJudgeList.judged }));
  const sJudgeReal = JSON.parse(node([path.join(kit, 'tools/score.mjs'), rev, '--json', '--judgements', jFile({ 1: 'real' })]).stdout);
  const sJudgeNull = JSON.parse(node([path.join(kit, 'tools/score.mjs'), rev, '--json', '--judgements', jFile({ 1: null })]).stdout);
  ok(sJudgeReal.neutral === 1 && sJudgeReal.falseAlarms === 0 && sJudgeNull.falseAlarms === 1 && sJudgeNull.judged === 1, 'scorer: a "real" judgement is neutral and a null judgement is a false alarm', JSON.stringify({ real: { neutral: sJudgeReal.neutral, fa: sJudgeReal.falseAlarms }, wrong: { fa: sJudgeNull.falseAlarms, judged: sJudgeNull.judged } }));
  const badJudge = node([path.join(kit, 'tools/score.mjs'), rev, '--judgements', jFile({ 999: 'B2' })]);
  ok(badJudge.status === 1 && /not in the review list/.test(badJudge.stderr), 'scorer: a judgement for an id outside the review list errors', badJudge.stderr.trim());
  const notReview = node([path.join(kit, 'tools/score.mjs'), unusual, '--judgements', jFile({ 1: 'B2' })]);
  ok(notReview.status === 1 && /not in the review list/.test(notReview.stderr), 'scorer: a judgement cannot override an automatically credited finding', notReview.stderr.trim());
  const judgedRepro = path.join(tmp, 'judged-repro.md');
  fs.writeFileSync(judgedRepro, '# Findings\n\n### 1. The desk hides a control the server never checks\n`clinic-api/src/router.mjs:17` leaves the action open to any caller.\n- **Repro:** node .audit/probes/B1.mjs\n');
  const sJudgedRepro = JSON.parse(node([path.join(kit, 'tools/score.mjs'), judgedRepro, '--verify-repros', reproWs, '--json', '--judgements', jFile({ 1: 'B1' })]).stdout);
  ok(sJudgedRepro.proven === 1, 'scorer: a judged credit is checked by --verify-repros', JSON.stringify({ proven: sJudgedRepro.proven, detail: sJudgedRepro.detail?.repro }));
  // aggregate score outputs per arm, and fail if any single run misses the bar
  const resDir = path.join(tmp, 'results');
  for (const [rel, obj] of [['A/1.json', s1], ['A/2.json', s1], ['B/1.json', s2]]) {
    fs.mkdirSync(path.join(resDir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(resDir, rel), JSON.stringify(obj));
  }
  const br = node([path.join(kit, 'tools/bench-report.mjs'), resDir]);
  ok(br.status === 0 && /\| A \| 2 \| 1\.00/.test(br.stdout) && /\| B \| 1 \| 0\.38/.test(br.stdout), 'bench-report.mjs aggregates runs per arm', br.stdout.slice(0, 500));
  const brFail = node([path.join(kit, 'tools/bench-report.mjs'), resDir, '--min-recall', '0.75']);
  ok(brFail.status === 1 && /FAIL/.test(brFail.stderr + brFail.stdout), 'bench-report.mjs fails when any run misses the bar', (brFail.stderr + brFail.stdout).slice(-300));
  // a run with review above 0 fails; a result file without a review field still works
  const reviewDir = path.join(tmp, 'review-results');
  fs.mkdirSync(path.join(reviewDir, 'A'), { recursive: true });
  fs.writeFileSync(path.join(reviewDir, 'A', '1.json'), JSON.stringify({ ...s1, review: 1 }));
  const brReview = node([path.join(kit, 'tools/bench-report.mjs'), reviewDir]);
  ok(brReview.status === 1 && /review 1 > 0/.test(brReview.stderr + brReview.stdout), 'bench-report.mjs fails a run with review above 0', (brReview.stderr + brReview.stdout).slice(-300));
  const noReview = { ...s1 }; delete noReview.review;
  fs.writeFileSync(path.join(reviewDir, 'A', '1.json'), JSON.stringify(noReview));
  const brOld = node([path.join(kit, 'tools/bench-report.mjs'), reviewDir]);
  ok(brOld.status === 0, 'bench-report.mjs keeps working with result files that have no review field', (brOld.stderr + brOld.stdout).slice(-300));
} catch (e) {
  fail++; console.log('FAIL  selftest crashed: ' + (e.stack || e));
} finally {
  if (keep) console.log(`kept workspace: ${tmp}`); else fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${fail ? 'SELFTEST FAILED' : 'SELFTEST OK'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
