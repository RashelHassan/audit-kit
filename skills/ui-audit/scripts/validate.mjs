#!/usr/bin/env node
// validate.mjs - checks the .audit/ files against the rules in FORMATS.md. Exit 1 on any error.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, findRepos } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help) { console.log('Usage: node validate.mjs [<root>] [--audit dir] [--no-refs]\nAlso checks that every cited path:line exists in the checked-out code (--no-refs skips that when the code is not checked out).\nValidates <root>/.audit (default root: cwd). Exit 1 if there are errors.'); process.exit(0); }
const root = path.resolve(args._[0] || '.');
const dir = path.resolve(args.audit || path.join(root, '.audit'));
const errors = []; const warns = [];
const err = (f, line, msg) => errors.push(`ERROR ${f}${line ? ':' + line : ''}  ${msg}`);
const warn = (f, msg) => warns.push(`warn  ${f}  ${msg}`);
const read = (n) => { try { return fs.readFileSync(path.join(dir, n), 'utf8').replace(/\r\n/g, '\n'); } catch { return null; } };

// Cited evidence must exist: a path:line in a finding is checked against the checked-out code (the root, or any repo under it).
const repoRoots = (() => { try { return [root, ...findRepos(root, 3)]; } catch { return [root]; } })();
const lineCache = new Map();
const resolveFile = (rel, base = null) => { for (const b of [...(base ? [base] : []), ...repoRoots]) { const f = path.resolve(b, rel); if (fs.existsSync(f) && fs.statSync(f).isFile()) return f; } return null; };
// A bare file name ("_quotaStore.ts:486") is accepted when exactly one tracked file has that name; zero or several is reported.
let nameIndex = null;
const byName = (name) => {
  if (!nameIndex) { nameIndex = new Map(); for (const r of repoRoots) { let out = ''; try { out = spawnSync('git', ['ls-files'], { cwd: r, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout || ''; } catch { /* not a repo */ } for (const f of out.split('\n').filter(Boolean)) { const n = path.basename(f); if (!nameIndex.has(n)) nameIndex.set(n, []); nameIndex.get(n).push(path.resolve(r, f)); } } }
  return nameIndex.get(name) || [];
};
const lineCount = (f) => { if (!lineCache.has(f)) { try { lineCache.set(f, fs.readFileSync(f, 'utf8').split('\n').length); } catch { lineCache.set(f, 0); } } return lineCache.get(f); };
const REF_RE = /(?<![\w./:@-])((?:[\w@.-]+\/)*[\w@-][\w@.-]*\.(?:tsx?|jsx?|mjs|cjs|json|rules|css|html|ya?ml|py|sh|md))(?::(\d+)(?:-(\d+))?)?/g;
/** Returns problems for every file reference in `text`. Prose words that merely look like files (e.g. "e.g.") are ignored unless they have a line number. */
function checkRefs(text) {
  const bad = []; if (!text) return bad;
  for (const m of text.matchAll(REF_RE)) {
    const [, rel, a, b] = m; let f = resolveFile(rel); let pool = null;
    if (!f) { // a bare name or a path missing its prefix ("types/quota.ts"): match tracked files by suffix; several matches are fine when the line fits one of them
      const hits = byName(path.basename(rel)).filter((h) => h.split(path.sep).join('/').endsWith('/' + rel));
      if (hits.length === 1) f = hits[0]; else if (hits.length > 1) pool = hits;
    }
    if (pool) { const hi = Math.max(Number(a || 0), Number(b || 0)); if (hi && hi > Math.max(...pool.map(lineCount))) bad.push(`${rel}:${a}${b ? '-' + b : ''} is beyond the end of every file with that name`); continue; }
    if (!f) { if (a || /[\/]/.test(rel)) bad.push(`${rel}${a ? ':' + a : ''} does not exist under ${path.basename(root)}`); continue; }
    const hi = Math.max(Number(a || 0), Number(b || 0)); const n = lineCount(f);
    if (hi && hi > n) bad.push(`${rel}:${a}${b ? '-' + b : ''} is beyond the end of the file (${n} lines)`);
  }
  return bad;
}

/** Parse "### ID | title" blocks with "- key: value" lines (values may continue on indented lines). */
function blocks(text, prefix) {
  const out = []; if (!text) return out;
  const ls = text.split('\n'); let cur = null;
  ls.forEach((l, i) => {
    const h = l.match(/^###\s+([A-Z]+-\d+)\s*(?:[|—–:-]\s*(.*))?$/);
    if (h) { cur = { id: h[1], title: h[2] || '', line: i + 1, f: {}, body: [] }; out.push(cur); return; }
    if (/^#{1,3}\s/.test(l)) { cur = null; return; }
    if (!cur) return;
    cur.body.push(l);
    const kv = l.match(/^-\s+([a-z-]+):\s*(.*)$/);
    if (kv) { cur.last = kv[1]; cur.f[kv[1]] = kv[2].trim(); } else if (cur.last && /^\s+\S/.test(l)) cur.f[cur.last] += ' ' + l.trim();
  });
  return out.filter((b) => !prefix || b.id.startsWith(prefix));
}
const filled = (v) => v && v.replace(/[<>_…]|\.\.\.|tbd|todo|n\/a/gi, '').trim().length > 2;
const uniq = (list, file) => { const seen = new Map(); for (const b of list) { if (seen.has(b.id)) err(file, b.line, `duplicate id ${b.id} (first at line ${seen.get(b.id)})`); else seen.set(b.id, b.line); } };

// STATE.md
const state = read('STATE.md');
const uiOnly = !state && read('ui/findings.md') !== null; // a UI-only audit has no bug-hunt STATE.md
if (!state && uiOnly) warn('STATE.md', 'not present (UI-only audit: fine)');
else if (!state) err('STATE.md', 0, 'missing: create it first (see FORMATS.md)');
else {
  if (!/##\s*Phases/i.test(state)) err('STATE.md', 0, 'no "## Phases" checklist');
  const na = state.match(/##\s*Next action\s*\n+([\s\S]*?)(?:\n##|$)/i);
  if (!na || !filled(na[1])) err('STATE.md', 0, '"## Next action" is empty: write what the next session must do');
}

// findings
const ftext = read('findings.md'); const F = blocks(ftext, 'FND'); uniq(F, 'findings.md');
const STATUS = ['candidate', 'confirmed', 'needs-validation', 'rejected', 'fixed', 'wontfix']; const SEV = ['critical', 'high', 'medium', 'low', 'info'];
const counts = {}; const sevCounts = {};
for (const b of F) {
  const st = (b.f.status || '').split(/\s/)[0].toLowerCase(); const sv = (b.f.severity || '').split(/\s/)[0].toLowerCase();
  if (!STATUS.includes(st)) err('findings.md', b.line, `${b.id}: status "${b.f.status || ''}" must be one of ${STATUS.join('|')}`);
  counts[st] = (counts[st] || 0) + 1; if (sv) sevCounts[sv] = (sevCounts[sv] || 0) + 1;
  if (b.f.severity && !SEV.includes(sv)) err('findings.md', b.line, `${b.id}: severity "${b.f.severity}" must be one of ${SEV.join('|')}`);
  const need = (keys) => keys.forEach((k) => { if (!filled(b.f[k])) err('findings.md', b.line, `${b.id} (${st}): "${k}" is required`); });
  if (st === 'confirmed') need(['severity', 'where', 'evidence', 'repro']);
  if (st === 'fixed') need(['fix', 'regression-test', 'blast-radius']);
  if (st === 'fixed' && state) { const ap = (state.match(/^-\s*fix-approved:\s*([^#\n]*)/mi) || [])[1]?.trim().toLowerCase() || 'none'; if (ap === 'none' || (ap !== 'all' && !ap.split(/[,\s]+/).includes(b.id.toLowerCase()))) err('findings.md', b.line, `${b.id} is fixed but STATE.md fix-approved does not allow it (the person decides what gets fixed)`); }
  if (st === 'confirmed' && (sv === 'critical' || sv === 'high') && !filled(b.f.preconditions)) warn('findings.md', `${b.id}: ${sv} without "preconditions" (who can trigger it, what must be true)`);
  if (st === 'rejected' || st === 'needs-validation') need(['verdict-note']);
  if (st === 'candidate' && !filled(b.f.where)) warn('findings.md', `${b.id}: candidate without "where"`);
  if (st !== 'rejected' && !args['no-refs']) { // evidence has to point at real code: where = error when the finding is confirmed/fixed, evidence = warning
    for (const msg of checkRefs(b.f.where)) (st === 'confirmed' || st === 'fixed' ? err('findings.md', b.line, `${b.id}: where: ${msg}`) : warn('findings.md', `${b.id}: where: ${msg}`));
    for (const msg of checkRefs(b.f.evidence)) warn('findings.md', `${b.id}: evidence: ${msg}`);
  }
}
// A root FINDINGS.md is the deliverable copy, not the audit state: a model that writes only the root copy
// leaves the audit unchecked. Catch that before the report.
const rootFindings = ['FINDINGS.md', 'findings.md'].map((n) => { try { return fs.readFileSync(path.join(root, n), 'utf8'); } catch { return null; } }).find((t) => t && /^###\s+FND-\d+/m.test(t));
const hasUiFindings = read('ui/findings.md') !== null;
if (rootFindings && !F.length) err('findings.md', 0, 'findings are in the root FINDINGS.md; move them into .audit/findings.md and run validate again');
else if (!ftext && state && !hasUiFindings) err('findings.md', 0, 'missing; write .audit/findings.md before the report');
else if (!ftext && !uiOnly) warn('findings.md', 'not created yet');

// invariants, workflows, relations
const inv = blocks(read('invariants.md'), 'INV'); uniq(inv, 'invariants.md');
for (const b of inv) { if (!filled(b.f['enforced-at'])) err('invariants.md', b.line, `${b.id}: "enforced-at" required`); if (!filled(b.f.check)) err('invariants.md', b.line, `${b.id}: "check" required (command, test, or probe)`); }
const wf = blocks(read('workflows.md'), 'WF'); uniq(wf, 'workflows.md');
for (const b of wf) { if (!filled(b.f.touches)) err('workflows.md', b.line, `${b.id}: "touches" required`); if (!b.body.some((l) => /^\d+\.\s+\S/.test(l))) err('workflows.md', b.line, `${b.id}: needs numbered steps with file:line`); }
const rel = blocks(read('relations.md'), 'REL'); uniq(rel, 'relations.md');
for (const b of rel) { if (!filled(b.f.provider)) err('relations.md', b.line, `${b.id}: "provider" required`); if (!filled(b.f.consumer)) err('relations.md', b.line, `${b.id}: "consumer" required`); }
for (const n of ['inventory.md', 'relations.md', 'workflows.md', 'invariants.md', 'ledger.md']) if (read(n) === null && !uiOnly) warn(n, 'not created yet');

// ledger
const ledger = read('ledger.md'); let covered = 0, total = 0;
if (ledger) {
  const candIds = new Set(F.filter((b) => (b.f.status || '').startsWith('candidate')).map((b) => b.id));
  ledger.split('\n').forEach((l, i) => {
    if (!/^\|/.test(l) || /^\|\s*-/.test(l) || /^\|\s*unit\s*\|/i.test(l)) return;
    const c = l.split('|').slice(1, -1).map((s) => s.trim()); const st = (c[3] || '').toLowerCase();
    if (!['uncovered', 'hunting', 'covered', 'out-of-scope'].includes(st)) { err('ledger.md', i + 1, `status "${c[3]}" must be uncovered|hunting|covered|out-of-scope`); return; }
    if (st !== 'out-of-scope') total++; if (st === 'covered') covered++;
    if (st === 'covered') for (const id of (c[4] || '').match(/FND-\d+/g) || []) if (candIds.has(id)) err('ledger.md', i + 1, `covered unit still has candidate ${id}: give it a verdict first`);
  });
}

// repro.txt. A line is executable, or "manual: <steps>" (needs a live service/console; sweep lists it, never runs it).
const repro = read('repro.txt'); const reproIds = new Set(); const reproKind = {};
if (repro) repro.split('\n').forEach((l, i) => {
  if (!l.trim() || l.trim().startsWith('#')) return;
  const p = l.split(' | '); if (p.length < 3) { err('repro.txt', i + 1, 'format is: ID | cwd | command (or: ID | cwd | manual: steps)'); return; }
  const id = p[0].trim(); reproIds.add(id);
  const manual = /^manual:/i.test(p.slice(2).join(' | ').trim());
  if (!manual && !args['no-refs']) { const cwdDir = path.resolve(root, p[1].trim()); for (const t of p.slice(2).join(' | ').split(/\s+/)) if (/\.(mjs|cjs|js|ts|sh|py)$/.test(t) && !/[<>*$]/.test(t) && !t.startsWith('-') && !resolveFile(t, cwdDir) && !fs.existsSync(path.resolve(cwdDir, t))) err('repro.txt', i + 1, `${id}: the command refers to ${t}, which does not exist (cwd ${p[1].trim()})`); }
  reproKind[id] = reproKind[id] === 'run' || !manual ? 'run' : 'manual';
  if (!F.some((b) => b.id === id) && !inv.some((b) => b.id === id)) err('repro.txt', i + 1, `${id} is not in findings.md or invariants.md`);
});
// A finding's own "repro: manual: ..." field counts as its manual repro, so the steps are written once.
const ownManual = (b) => /^manual:/i.test((b.f.repro || '').trim());
let nConfirmed = 0, nRun = 0, nManual = 0;
for (const b of F) {
  const st = (b.f.status || '').split(/\s/)[0]; const sv = (b.f.severity || '').split(/\s/)[0].toLowerCase();
  if (st !== 'confirmed' && st !== 'fixed') continue;
  const kind = reproKind[b.id] || (ownManual(b) ? 'manual' : '');
  if (st === 'confirmed') { nConfirmed++; if (kind === 'run') nRun++; else if (kind === 'manual') nManual++; }
  if (!kind && repro !== null) err('repro.txt', 0, `${b.id} is ${st} but has no repro line (an executable command, or "manual: steps")`);
  if (kind === 'manual' && st === 'confirmed' && (sv === 'critical' || sv === 'high')) warn('findings.md', `${b.id}: ${sv} but the repro is manual only. Write a probe if the logic can be run without a live service (mock db: see audit-hunt); otherwise say in "needs-check" what only the owner can verify.`);
  if (st === 'fixed' && kind === 'manual') warn('findings.md', `${b.id}: fixed with a manual repro only, so the sweep cannot catch a regression`);
}
if (repro === null && F.some((b) => /confirmed|fixed/.test(b.f.status || '') && !ownManual(b))) err('repro.txt', 0, 'missing, but there are confirmed/fixed findings without a manual repro');
for (const b of F) if ((b.f.status || '').startsWith('needs-validation') && !filled(b.f['needs-check'])) warn('findings.md', `${b.id}: needs-validation without "needs-check" (the exact thing only the owner can verify, and where to look)`);

// UI findings (ui/findings.md): status open|fixed|wontfix|not-seen; severity critical|high|medium|low
const uiText = (() => { try { return fs.readFileSync(path.join(dir, 'ui', 'findings.md'), 'utf8').replace(/\r\n/g, '\n'); } catch { return null; } })();
const UX = blocks(uiText, 'UXF'); uniq(UX, 'ui/findings.md');
for (const b of UX) {
  const st = (b.f.status || '').split(/\s/)[0].toLowerCase(); const sv = (b.f.severity || '').split(/\s/)[0].toLowerCase();
  if (!['open', 'fixed', 'wontfix', 'not-seen'].includes(st)) err('ui/findings.md', b.line, `${b.id}: status must be open|fixed|wontfix|not-seen`);
  if (!['critical', 'high', 'medium', 'low'].includes(sv)) err('ui/findings.md', b.line, `${b.id}: severity must be critical|high|medium|low`);
  for (const k of ['surface', 'evidence', 'problem', 'suggestion']) if (!filled(b.f[k])) err('ui/findings.md', b.line, `${b.id}: "${k}" is required`);
  if (st === 'fixed' && !filled(b.f['fixed-in'])) err('ui/findings.md', b.line, `${b.id}: fixed needs "fixed-in" (files + after-screenshot)`);
  if (st === 'not-seen' && !/code|static|not rendered/i.test(b.f.evidence || '')) warn('ui/findings.md', `${b.id}: not-seen finding should say its evidence is code-only`);
}

// summary
console.log(`.audit check: ${dir}`);
console.log(`findings: ${F.length} ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ')}   severity: ${Object.entries(sevCounts).map(([k, v]) => `${k}=${v}`).join(' ') || '-'}`);
if (nConfirmed) console.log(`confirmed: ${nConfirmed}  executable repro: ${nRun}  manual-only: ${nManual}${nManual > nConfirmed / 2 ? '  (more than half are manual: prefer a probe)' : ''}`);
console.log(`invariants: ${inv.length}  workflows: ${wf.length}  relations: ${rel.length}  repro lines: ${reproIds.size}`);
console.log(`ui findings: ${UX.length} ${['open','fixed','wontfix','not-seen'].map((k) => `${k}=${UX.filter((b) => (b.f.status||'').startsWith(k)).length}`).join(' ')}`);
console.log(`ledger coverage: ${total ? Math.round((covered / total) * 100) : 0}% (${covered}/${total} units covered)`);
[...errors, ...warns].forEach((l) => console.log(l));
console.log(errors.length ? `\nFAILED: ${errors.length} error(s)` : '\nOK: no errors');
process.exit(errors.length ? 1 : 0);
