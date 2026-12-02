#!/usr/bin/env node
// sweep.mjs - run every command in .audit/repro.txt. Exit 0 from a command = bug fixed / invariant holds.
// Catches REGRESSIONS: a finding marked fixed whose repro goes red again.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help) { console.log('Usage: node sweep.mjs [<root>] [--audit dir] [--only ID[,ID]] [--timeout 120] [--dry] [--approve [ID,ID]] [--env NAME,NAME] [--inherit-env]\nRuns <audit>/repro.txt lines "ID | cwd | command". Lines whose command starts "manual:" (and findings whose repro: field starts "manual:") are listed as MANUAL, never run. Commands run only after approval (repro.approved.json, per command hash; --approve records it), with a scrubbed environment (--env adds names, --inherit-env passes everything). Exit 1 on REGRESSION or VIOLATED, 3 when commands still need approval.'); process.exit(0); }
const root = path.resolve(args._[0] || '.');
const dir = path.resolve(args.audit || path.join(root, '.audit'));
const timeout = Number(args.timeout || 120) * 1000;
const only = args.only && args.only !== true ? new Set(String(args.only).split(',')) : null;
const read = (n) => { try { return fs.readFileSync(path.join(dir, n), 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; } };

const status = {}; const ownManual = {};
for (const m of read('findings.md').matchAll(/^###\s+(FND-\d+)[^\n]*\n([\s\S]*?)(?=^###\s|(?![\s\S]))/gm)) {
  const s = m[2].match(/^-\s+status:\s*([a-z-]+)/m); status[m[1]] = s ? s[1] : 'candidate';
  const r = m[2].match(/^-\s+repro:\s*(manual:.*)$/mi); if (r && ['confirmed', 'fixed'].includes(status[m[1]])) ownManual[m[1]] = r[1].trim();
}

const redact = (s) => s.replace(/(key|token|secret|password|passwd|authorization)(["']?\s*[:=]\s*["']?)[^\s"',;]{6,}/gi, '$1$2<REDACTED>').replace(/Bearer\s+[A-Za-z0-9._-]{12,}/g, 'Bearer <REDACTED>').replace(/[A-Za-z0-9+/_-]{40,}={0,2}/g, '<REDACTED>');
const entries = read('repro.txt').split('\n').map((l, i) => ({ l, i: i + 1 })).filter(({ l }) => l.trim() && !l.trim().startsWith('#')).map(({ l, i }) => { const p = l.split(' | '); return { id: (p[0] || '').trim(), cwd: (p[1] || '.').trim(), cmd: p.slice(2).join(' | ').trim(), line: i }; }).filter((e) => e.id && e.cmd && (!only || only.has(e.id)));
// a finding's own "repro: manual: ..." counts when repro.txt has no line for it
for (const [id, cmd] of Object.entries(ownManual)) if (!entries.some((e) => e.id === id) && (!only || only.has(id))) entries.push({ id, cwd: '.', cmd, line: 0 });
if (!entries.length) { console.log('No repro lines to run (create .audit/repro.txt: "ID | cwd | command").'); process.exit(0); }

// Execution safety: a repro line is a shell command. It runs only after approval, in a scrubbed environment.
// A command that arrived with the repo (a committed .audit/) was not written by you: read it (--dry) before --approve.
const approvedFile = path.join(dir, 'repro.approved.json');
let approved = {}; try { approved = JSON.parse(fs.readFileSync(approvedFile, 'utf8')); } catch { /* none yet */ }
const hashOf = (e) => crypto.createHash('sha256').update(`${e.id}|${e.cwd}|${e.cmd}`).digest('hex').slice(0, 16);
const runnable = entries.filter((e) => !/^manual:/i.test(e.cmd));
if (args.approve && !args.dry) {
  const ids = args.approve === true ? null : new Set(String(args.approve).split(','));
  const next = {};
  for (const e of runnable) { const h = hashOf(e); if (approved[h]) next[h] = approved[h]; else if (!ids || ids.has(e.id)) next[h] = { id: e.id, cwd: e.cwd, cmd: e.cmd, approved: new Date().toISOString() }; }
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(approvedFile, JSON.stringify(next, null, 2) + '\n'); approved = next; // also drops approvals of commands that no longer exist
}
const KEEP_ENV = new Set(['PATH', 'HOME', 'USER', 'USERNAME', 'LOGNAME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', 'TEMP', 'TMP', 'SHELL', 'TERM', 'TZ', 'CI', 'NODE_PATH', 'NODE_OPTIONS', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'COMSPEC', 'PATHEXT', 'windir']);
const extraEnv = new Set(args.env && args.env !== true ? String(args.env).split(',') : []);
const childEnv = args['inherit-env'] ? process.env : Object.fromEntries(Object.entries(process.env).filter(([k]) => KEEP_ENV.has(k) || k.startsWith('AUDIT_') || extraEnv.has(k)));
let pending = 0;
const rows = []; let bad = 0;
for (const e of entries) {
  const cwd = path.resolve(root, e.cwd);
  if (/^manual:/i.test(e.cmd)) { // needs a person, a live service or a console: listed, never run, never a failure
    if (args.dry) console.log(`[dry] ${e.id} | ${e.cwd} | ${e.cmd}`); else rows.push({ id: e.id, verdict: 'MANUAL', secs: '-', tail: redact(e.cmd.replace(/^manual:\s*/i, '')).slice(0, 200), cwd: e.cwd });
    continue;
  }
  if (args.dry) { console.log(`[dry] ${e.id} | ${e.cwd} | ${e.cmd}${approved[hashOf(e)] ? '' : '   <- NOT APPROVED'}`); continue; }
  if (!approved[hashOf(e)]) { pending++; rows.push({ id: e.id, verdict: 'NEEDS APPROVAL', secs: '-', tail: redact(e.cmd).slice(0, 200), cwd: e.cwd }); continue; }
  const t0 = Date.now();
  const r = spawnSync(e.cmd, { shell: true, cwd, timeout, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, env: childEnv });
  const pass = r.status === 0 && !r.error; const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const st = status[e.id]; let verdict;
  if (e.id.startsWith('INV')) verdict = pass ? 'HOLDS' : 'VIOLATED';
  else if (st === 'fixed') verdict = pass ? 'OK' : 'REGRESSION';
  else verdict = pass ? 'UNEXPECTED PASS' : 'STILL RED';
  if (verdict === 'REGRESSION' || verdict === 'VIOLATED') bad++;
  const tail = pass ? '' : redact(`${r.error ? String(r.error.message) + '\n' : ''}${r.stdout || ''}${r.stderr || ''}`).trim().split('\n').filter((l) => !/ExperimentalWarning|--trace-warnings|DeprecationWarning/.test(l)).slice(-3).join(' / ').slice(0, 300);
  rows.push({ id: e.id, verdict, secs, tail, cwd: e.cwd });
}
if (!args.dry) {
  const head = `| id | verdict | secs | where | last output (failures) / manual steps |\n|---|---|---|---|---|\n`;
  const md = `# Sweep ${new Date().toISOString()}\n\nOK/HOLDS = good. REGRESSION/VIOLATED = fix first. STILL RED = known open bug. UNEXPECTED PASS = the repro may be wrong. MANUAL = not run: a person has to check it (steps in the last column).\n\n${head}${rows.map((r) => `| ${r.id} | **${r.verdict}** | ${r.secs} | ${r.cwd} | ${r.tail.replace(/\|/g, '/')} |`).join('\n')}\n`;
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'sweep-last.md'), md);
  console.log(md);
  const nManual = rows.filter((r) => r.verdict === 'MANUAL').length;
if (nManual) console.log(`${nManual} manual repro(s) not run: they need a person or a live service (see MANUAL rows).`);
if (pending) console.log(`${pending} command(s) NOT RUN: not approved yet. Read them with --dry, then re-run with --approve (all) or --approve ID,ID. Environment is scrubbed (${args['inherit-env'] ? 'inherited in full by request' : 'only PATH, HOME, locale, AUDIT_* and --env names are passed'}).`);
console.log(bad ? `FAILED: ${bad} regression/violation(s)` : pending ? 'No regressions among the commands that ran.' : 'No regressions.');
}
process.exit(bad ? 1 : pending ? 3 : 0);
