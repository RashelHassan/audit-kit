#!/usr/bin/env node
// delta.mjs: what changed since the last audit, and which parts of the audit does it touch?
//   node delta.mjs <root> [--write]
// Reads .audit/audited.json (written by `fresh.mjs --mark`), diffs each repo from that commit to HEAD,
// and looks for the changed files in findings, workflows, invariants, relations and the ledger.
// Output: findings to re-verify, workflows/invariants to re-read, and new code nobody has mapped.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, findRepos, git, CODE_EXT, isTest, ensureDir } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) { console.log('Usage: node delta.mjs <root> [--write]\nDiffs every repo against the commit recorded in .audit/audited.json (fresh.mjs --mark) and maps changed files to findings, workflows and invariants.'); process.exit(args.help ? 0 : 1); }
const root = path.resolve(args._[0]);
const dir = path.join(root, '.audit');
let audited;
try { audited = JSON.parse(fs.readFileSync(path.join(dir, 'audited.json'), 'utf8')); } catch { console.error('No .audit/audited.json: run `fresh.mjs <root> --mark` when an audit is final, then use delta.mjs on the next round. Without it, treat this as a first audit.'); process.exit(1); }

// every audit file, split into blocks "### ID | title" so a hit names the block
const blocks = [];
for (const f of ['findings.md', 'workflows.md', 'invariants.md', 'relations.md', 'ledger.md']) {
  let t; try { t = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n'); } catch { continue; }
  if (f === 'ledger.md') { for (const l of t.split('\n').filter((x) => x.startsWith('|') && !/^\|[-\s|]+\|$/.test(x) && !/^\|\s*unit/i.test(x))) blocks.push({ id: 'ledger: ' + (l.split('|')[1] || '').trim(), text: l }); continue; }
  let cur = null;
  for (const l of t.split('\n')) { const h = l.match(/^###\s+([A-Z]+-\d+)\s*\|?\s*(.*)$/); if (h) { cur = { id: `${h[1]} ${h[2]}`.trim(), text: '' }; blocks.push(cur); } else if (cur) cur.text += l + '\n'; }
}
const lines = ['# Delta since last audit', `- generated: ${new Date().toISOString().slice(0, 10)}`, ''];
let touched = 0, unmapped = 0;
for (const repo of findRepos(root)) {
  const name = path.basename(repo); const rec = audited[name];
  if (!rec) { lines.push(`## ${name}`, '- not in audited.json: new repo since the last audit, map it from scratch.', ''); continue; }
  const head = git(repo, ['rev-parse', 'HEAD']);
  if (head === rec.sha) { lines.push(`## ${name}`, `- unchanged since ${rec.sha.slice(0, 7)} (${rec.date}).`, ''); continue; }
  if (!git(repo, ['cat-file', '-t', rec.sha])) { lines.push(`## ${name}`, `- audited commit ${rec.sha.slice(0, 7)} is not in this clone (shallow, force-pushed or wrong repo). Cannot diff; re-audit fully or fetch history.`, ''); continue; }
  const changed = git(repo, ['diff', '--name-status', '--ignore-cr-at-eol', `${rec.sha}..HEAD`]).split('\n').filter(Boolean).map((l) => { const [s, ...p] = l.split('\t'); return { s: s[0], f: p[p.length - 1] }; });
  const code = changed.filter((c) => CODE_EXT.test(c.f) || /\.rules$/.test(c.f));
  lines.push(`## ${name}: ${rec.sha.slice(0, 7)} -> ${head.slice(0, 7)} (${git(repo, ['rev-list', '--count', `${rec.sha}..HEAD`])} commits, ${changed.length} files, ${code.length} code)`);
  const hitRows = [], newRows = [];
  for (const c of code) {
    const base = c.f.split('/').pop();
    const hits = blocks.filter((b) => b.text.includes(c.f) || b.id.includes(c.f) || new RegExp(`(?:^|[\\s/\`(])${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?::\\d+|\\b)`).test(b.text));
    if (hits.length) { touched++; hitRows.push(`- \`${c.f}\` (${c.s}) -> ${hits.map((h) => h.id).slice(0, 6).join('; ')}`); }
    else if (!isTest(c.f)) { unmapped++; newRows.push(`- \`${c.f}\` (${c.s})`); }
  }
  lines.push(hitRows.length ? '### Changed files the audit already refers to (re-read these blocks; re-run their repro with sweep.mjs)' : '### No changed file is referred to by the audit', ...hitRows.slice(0, 60), '');
  if (newRows.length) lines.push('### Changed or new code the audit never mentioned (map and hunt it: add to the ledger)', ...newRows.slice(0, 60), newRows.length > 60 ? `- +${newRows.length - 60} more` : '', '');
  const dead = changed.filter((c) => c.s === 'D'); if (dead.length) lines.push(`### Deleted (${dead.length}): any finding whose \`where\` is here may be fixed or moved`, ...dead.slice(0, 20).map((c) => `- \`${c.f}\``), '');
}
lines.push(`Summary: ${touched} changed files touch existing audit blocks, ${unmapped} changed files are unmapped. Next: re-verify the touched blocks, extend the ledger for the unmapped files, run sweep.mjs.`);
const out = lines.join('\n'); console.log(out);
if (args.write) { fs.writeFileSync(path.join(ensureDir(dir), 'delta.md'), out + '\n'); console.log(`\nwritten: ${path.join(dir, 'delta.md')}`); }
