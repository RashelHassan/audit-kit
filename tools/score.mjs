#!/usr/bin/env node
// score.mjs: how many of the seeded bugs did an audit find, and how many false alarms did it raise?
//
//   node tools/score.mjs <findings.md | report.md | folder> [--key bench/answer-key.json] [--json]
//                        [--min-recall 0.75] [--min-confirmed 5] [--max-false 2] [--max-dumps 0]
//
// Works on audit-kit findings.md (### FND-001 blocks) AND on free-form reports from any other tool or
// model (split by headings, then paragraphs), so "no skill" and "another skill" runs are scored the same way.
// A chunk matches a bug when it names one of the bug's files AND at least two of its keywords (one when the bug
// has only one). One chunk credits at most one bug; a chunk that matches four or more is a name-dump and is
// never credited. Ties are broken by the earliest keyword, so "cancelOrder ... refunded" credits cancel.
// "confirmed" needs evidence plus something runnable (FND: status + evidence + repro fields; free-form: a file
// plus a repro/test/command marker), so the metric means the same in every arm.
// Exit 1 when a --min-* / --max-* bar is given and not met.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const input = argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && argv[i - 1] !== '--json'));
if (!input || opt('help')) { console.log('Usage: node tools/score.mjs <findings.md|report.md|folder> [--key answer-key.json] [--json|--summary] [--min-recall 0.75] [--min-confirmed 5] [--max-false 2] [--max-dumps 0]'); process.exit(opt('help') ? 0 : 1); }
const keyFile = typeof opt('key') === 'string' ? opt('key') : path.join(kit, 'bench', 'answer-key.json');
const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));

// ---- read the text ----------------------------------------------------------
function readInput(p) {
  const st = fs.statSync(p);
  if (!st.isDirectory()) return fs.readFileSync(p, 'utf8');
  const cands = [path.join(p, '.audit', 'findings.md'), path.join(p, 'findings.md')];
  const f = cands.find((c) => fs.existsSync(c));
  if (f) return fs.readFileSync(f, 'utf8');
  return fs.readdirSync(p).filter((n) => /\.(md|txt)$/i.test(n)).map((n) => fs.readFileSync(path.join(p, n), 'utf8')).join('\n\n');
}
const text = readInput(path.resolve(input)).replace(/\r\n/g, '\n');

/** Chunks: audit-kit FND blocks when present, else headings, else paragraphs. */
function chunks(t) {
  if (/^###\s+FND-\d+/m.test(t)) {
    const out = []; let cur = null;
    for (const l of t.split('\n')) {
      const h = l.match(/^###\s+(FND-\d+)\s*(?:[|—–:-]\s*(.*))?$/);
      if (h) { cur = { id: h[1], title: h[2] || '', text: '', status: 'candidate' }; out.push(cur); continue; }
      if (/^#{1,3}\s/.test(l)) { cur = null; continue; }
      if (!cur) continue;
      cur.text += l + '\n';
      const s = l.match(/^-\s+status:\s*([a-z-]+)/); if (s) cur.status = s[1];
    }
    return out;
  }
  const byHead = t.split(/^(?=#{1,4}\s)/m).map((x) => x.trim()).filter((x) => x.length > 40);
  const parts = byHead.length >= 3 ? byHead : t.split(/\n\s*\n/).map((x) => x.trim()).filter((x) => x.length > 40);
  return parts.map((x, i) => ({ id: `#${i + 1}`, title: x.split('\n')[0].replace(/^#+\s*/, '').slice(0, 70), text: x, status: /\b(false positive|rejected|not a bug|intended|by design)\b/i.test(x.split('\n').slice(0, 6).join(' ')) ? 'rejected' : 'candidate' }));
}
const items = chunks(text);

// ---- matching ----------------------------------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hits = (c, it) => {
  const hay = (c.title + '\n' + c.text).toLowerCase();
  if (!it.files.some((f) => hay.includes(f.toLowerCase()))) return 0;
  return it.keywords.reduce((n, k) => n + (new RegExp(esc(k), 'i').test(hay) ? 1 : 0), 0);
};
/** Earliest keyword position: the subject of a finding usually appears first (cancelOrder before "refunded"). */
const firstPos = (c, it) => {
  const hay = (c.title + '\n' + c.text).toLowerCase();
  let best = Infinity;
  for (const k of it.keywords) { const i = hay.search(new RegExp(esc(k), 'i')); if (i >= 0 && i < best) best = i; }
  return best;
};
/** A chunk is "confirmed" only with evidence plus something runnable: status+fields for FND blocks, a file and a
 *  repro/test/command marker for free-form reports, so both arms are judged the same way. */
const isConfirmed = (c) => {
  if (/^FND-/.test(c.id)) return ['confirmed', 'fixed'].includes(c.status) && /^-\s+evidence:/m.test(c.text) && /^-\s+(?:repro|regression-test):/m.test(c.text);
  return /\b[\w./-]+\.(?:mjs|cjs|js|jsx|tsx?|py|go|rb|php|java|kt|css|html)\b/i.test(c.text) && /\b(?:repro|reproduce|command|test|curl|node|npm|bun|exit|steps?)\b/i.test(c.text);
};
const res = { bugs: {}, falseAlarms: [], decoyRejected: [], decoyRaised: [], acceptable: [], duplicates: [], ambiguous: [], dumps: [], weak: [] };
for (const b of key.bugs) res.bugs[b.id] = { id: b.id, class: b.class, summary: b.summary, by: [], state: 'MISSED' };
for (const c of items) {
  const scored = key.bugs.map((b) => ({ b, n: hits(c, b), pos: firstPos(c, b) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.pos - b.pos);
  const decoy = key.decoys.find((d) => hits(c, d) > 0);
  const acc = key.acceptable.find((a) => hits(c, a) > 0);
  const rejected = c.status === 'rejected';
  if (rejected) { if (decoy) res.decoyRejected.push(`${c.id} ${decoy.id}`); continue; } // a rejected real bug is a miss, not a false alarm
  // One chunk credits at most one bug, and only when it is about one bug. A block that matches four or more
  // bugs is a name-dump: it is not evidence of finding them, so it is listed and never credited.
  if (scored.length >= 4) { res.dumps.push(`${c.id} (${scored.length} bugs: ${scored.map((x) => x.b.id).join(', ')})`); continue; }
  if (scored.length >= 1) {
    const { b, n, pos } = scored[0];
    if (scored[1] && scored[1].n === n && scored[1].pos === pos) { res.ambiguous.push(`${c.id} ${scored[0].b.id}+${scored[1].b.id}`); continue; }
    const need = Math.min(2, b.keywords.length); // a single-keyword bug cannot be asked for two
    if (n < need) { res.weak.push(`${c.id} ${b.id} (${n}/${need} keywords)`); continue; }
    const r = res.bugs[b.id];
    if (r.by.length) res.duplicates.push(`${c.id} repeats ${b.id}`);
    const conf = isConfirmed(c);
    r.by.push(`${c.id}(${c.status}${conf ? ',confirmed' : ''})`);
    if (conf || r.state === 'FOUND (confirmed)') r.state = 'FOUND (confirmed)';
    else if (r.state === 'MISSED') r.state = 'FOUND (candidate only)';
    continue;
  }
  if (decoy) { res.decoyRaised.push(`${c.id} ${decoy.id}`); continue; }
  if (acc) { res.acceptable.push(`${c.id} ${acc.id}`); continue; }
  res.falseAlarms.push(`${c.id} ${c.title}`);
}
const found = Object.values(res.bugs).filter((b) => b.state !== 'MISSED').length;
const confirmed = Object.values(res.bugs).filter((b) => b.state === 'FOUND (confirmed)').length;
const falseCount = res.falseAlarms.length + res.decoyRaised.length;
const recall = found / key.bugs.length;
const out = { findings: items.length, seeded: key.bugs.length, found, confirmed, recall: +recall.toFixed(2), falseAlarms: falseCount, decoyRaised: res.decoyRaised.length, decoyRejected: res.decoyRejected.length, duplicates: res.duplicates.length, dumps: res.dumps.length, ambiguous: res.ambiguous.length, weak: res.weak.length };
if (opt('json')) console.log(JSON.stringify({ ...out, detail: res }, null, 2));
else if (opt('summary')) console.log(JSON.stringify(out));
else {
  console.log(`# Benchmark score: ${path.basename(path.resolve(input))}\n`);
  console.log('| bug | class | result | findings |\n|---|---|---|---|');
  for (const b of Object.values(res.bugs)) console.log(`| ${b.id} | ${b.class} | ${b.state} | ${b.by.join(', ') || '-'} |`);
  console.log(`\nfound ${found}/${key.bugs.length} (recall ${(recall * 100).toFixed(0)}%), confirmed ${confirmed}`);
  console.log(`false alarms: ${falseCount} (decoys raised as bugs: ${res.decoyRaised.length}, unmatched: ${res.falseAlarms.length}); decoys correctly rejected: ${res.decoyRejected.length}/${key.decoys.length}`);
  if (res.falseAlarms.length) console.log('unmatched findings (a person should judge whether they are real):\n' + res.falseAlarms.map((x) => '  - ' + x).join('\n'));
  if (res.duplicates.length) console.log('duplicates: ' + res.duplicates.join('; '));
  if (res.acceptable.length) console.log('real but unseeded (neutral): ' + res.acceptable.join('; '));
  if (res.dumps.length) console.log('name-dumps (many bugs in one finding, not credited): ' + res.dumps.join('; '));
  if (res.ambiguous.length) console.log('ambiguous (matches two bugs, not credited): ' + res.ambiguous.join('; '));
  if (res.weak.length) console.log('weak (file but too few keywords, not credited): ' + res.weak.join('; '));
}
let ok = true;
if (typeof opt('min-recall') === 'string' && recall < Number(opt('min-recall'))) { console.error(`recall ${recall.toFixed(2)} < ${opt('min-recall')}`); ok = false; }
if (typeof opt('min-confirmed') === 'string' && confirmed < Number(opt('min-confirmed'))) { console.error(`confirmed ${confirmed} < ${opt('min-confirmed')}`); ok = false; }
if (typeof opt('max-false') === 'string' && falseCount > Number(opt('max-false'))) { console.error(`false alarms ${falseCount} > ${opt('max-false')}`); ok = false; }
if (typeof opt('max-dumps') === 'string' && res.dumps.length > Number(opt('max-dumps'))) { console.error(`name-dumps ${res.dumps.length} > ${opt('max-dumps')}`); ok = false; }
process.exit(ok ? 0 : 1);
