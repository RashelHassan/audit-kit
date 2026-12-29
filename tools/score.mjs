#!/usr/bin/env node
// score.mjs: how many of the seeded bugs did an audit find, and how many false alarms did it raise?
//
//   node tools/score.mjs <findings.md | report.md | folder> [--key bench/answer-key.json] [--json]
//                        [--min-recall 0.75] [--min-confirmed 5] [--max-false 2] [--max-dumps 0]
//                        [--verify-repros <workspace>] [--judgements <file>]
//
// The key is version 2: each bug has a `where` (files and symbols) and a `meaning` (groups of regular
// expressions). A finding is about a bug when it names one of its files or symbols AND every meaning group
// matches, so another problem in the same function does not match. Reports are split into findings first:
// audit-kit `### FND-001 | title` blocks, or free-form headings (a numbered heading such as `### 5. title` is a
// finding and its number is the id). Duplicate ids are counted once. A finding that matches four or more bugs is
// a name-dump and gives no credit. A finding that matches a neutral entry and no bug is neutral. A finding that
// matches nothing is put in the review list for a person, not counted as a false alarm; the entry names the
// missed bugs whose place it matches. `--judgements <file>` maps review ids to a bug id, a list of bug ids, a
// neutral id, "real" (a true but unseeded problem) or null (wrong). A judged finding leaves the review list and
// counts like an automatic credit, a neutral, or a false alarm.
//
// `--verify-repros <workspace>` runs every credited `node .audit/probes/...` command in a throw-away copy of the
// workspace: it must exit non-zero on the original code and 0 with that bug's fix applied. The count is `proven`.
// Exit 1 when a --min-* / --max-* bar is given and not met.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---- arguments --------------------------------------------------------------
function parseArgv(argv) {
  const opts = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const name = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { opts[name] = next; i++; } else opts[name] = true;
    } else positional.push(a);
  }
  return { opts, positional };
}
const { opts, positional } = parseArgv(process.argv.slice(2));
const usage = 'Usage: node tools/score.mjs <findings.md|report.md|folder> [--key answer-key.json] [--json|--summary] [--min-recall 0.75] [--min-confirmed 5] [--max-false 2] [--max-dumps 0] [--verify-repros <workspace>] [--judgements <file>]';
const input = positional[0];
if (!input || opts.help) { console.log(usage); process.exit(opts.help ? 0 : 1); }
const keyFile = typeof opts.key === 'string' ? opts.key : path.join(kit, 'bench', 'answer-key.json');
const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const bugs = key.bugs || [];
const neutralEntries = key.neutral || key.acceptable || [];
const decoys = key.decoys || [];

// Every meaning pattern is compiled once, so a typo fails loudly instead of vanishing. A pattern string that
// starts with `cs:` is compiled without the `i` flag (the prefix is not part of the pattern).
const patternCache = new Map();
for (const entry of [...bugs, ...neutralEntries, ...decoys]) {
  for (const group of entry.meaning || []) {
    for (const p of group) {
      if (typeof p !== 'string') {
        console.error(`invalid pattern in ${entry.id}: ${JSON.stringify(p)}`);
        process.exit(1);
      }
      if (patternCache.has(p)) continue;
      const cs = p.startsWith('cs:');
      const src = cs ? p.slice(3) : p;
      try { patternCache.set(p, new RegExp(src, cs ? '' : 'i')); }
      catch {
        console.error(`invalid pattern in ${entry.id}: ${p}`);
        process.exit(1);
      }
    }
  }
}
const compile = (p) => patternCache.get(p);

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

// ---- split the report into findings -----------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FND_HEAD = /^(#{1,6})\s+(FND-\d+)\s*(?:[|—–:.-]\s*(.*))?$/;
const NUM_HEAD = /^(#{1,6})\s+(\d+)[.)]\s+(.+?)\s*$/;
const ANY_HEAD = /^#{1,6}\s/;
// A heading is a section label, not a finding. "Finding: X" and "High: X" are still findings.
const SECTION = /\b(summary|method|scope|overview|introduction|background|approach|contents|checked|not (reported|flagged)|latent|risks?|appendix|notes?|conclusion|recommendation|severity|critical|high|medium|low|info|findings?|audit|review|legend|tldr|table)\b(?!\s*[:.\-–—]\s*\S)/i;

/** Walk lines, ignoring fenced code, and call onLine(line, inFence). */
function eachLine(lines, fn) {
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; fn(line, true); continue; }
    fn(line, fence);
  }
}

function locationOf(body) {
  const m = body.match(/^[\s>*\-]*\*{0,2}(?:where|location|file\s*\/\s*line)\s*\*{0,2}\s*:?\s*\*{0,2}\s*(.+)$/im);
  return m ? m[1].trim() : '';
}
function reproOf(body) {
  const m = body.match(/^[\s>*\-]*\*{0,2}(?:repro|reproduce)\s*\*{0,2}\s*:\s*\*{0,2}\s*(.+)$/im);
  return m ? m[1].trim() : '';
}
function isComplete(f) {
  return f.text.trim().length >= 80 || !!f.where || !!f.repro || f.status !== 'candidate';
}
/** First complete occurrence of an id wins; later repeats are counted once. */
function dedupe(findings) {
  const seen = new Map();
  for (const f of findings) {
    const prev = seen.get(f.id);
    if (!prev) { seen.set(f.id, f); continue; }
    if (!isComplete(prev) && isComplete(f)) seen.set(f.id, f);
  }
  return [...seen.values()];
}

function parseFindings(t) {
  const lines = t.split('\n');
  const fnd = lines.some((l) => FND_HEAD.test(l));
  if (fnd) {
    const out = []; let cur = null;
    eachLine(lines, (line, fence) => {
      if (!fence) {
        const h = line.match(FND_HEAD);
        if (h) { cur = { id: h[2], title: (h[3] || '').trim(), text: '', status: 'candidate', where: '', repro: '' }; out.push(cur); return; }
        if (ANY_HEAD.test(line)) { cur = null; return; }
      }
      if (!cur) return;
      cur.text += line + '\n';
      const s = line.match(/^-\s+status:\s*([a-z-]+)/i); if (s) cur.status = s[1].toLowerCase();
    });
    for (const f of out) { f.where = locationOf(f.text); f.repro = reproOf(f.text); }
    return dedupe(out);
  }

  const numbered = lines.some((l) => NUM_HEAD.test(l));
  if (numbered) {
    const out = []; let cur = null;
    eachLine(lines, (line, fence) => {
      if (!fence) {
        const h = line.match(NUM_HEAD);
        if (h) { cur = { id: h[2], title: h[3].trim(), text: '', status: 'candidate', where: '', repro: '' }; out.push(cur); return; }
        if (ANY_HEAD.test(line)) { cur = null; return; }
      }
      if (!cur) return;
      cur.text += line + '\n';
    });
    for (const f of out) { f.where = locationOf(f.text); f.repro = reproOf(f.text); }
    return dedupe(out);
  }

  // Free-form headings. Section, summary and method headings are not findings.
  const chunks = t.split(/^(?=#{1,6}\s)/m).map((x) => x.trim()).filter(Boolean);
  const out = [];
  let n = 0;
  for (const chunk of chunks) {
    const first = chunk.split('\n')[0];
    if (!ANY_HEAD.test(first)) continue;
    const title = first.replace(/^#{1,6}\s+/, '').trim();
    if (!title || SECTION.test(title)) continue;
    if (chunk.length <= 40) continue;
    n++;
    const status = /\b(false positive|rejected|not a bug|intended|by design)\b/i.test(chunk.split('\n').slice(0, 8).join(' ')) ? 'rejected' : 'candidate';
    out.push({ id: `#${n}`, title, text: chunk, status, where: locationOf(chunk), repro: reproOf(chunk) });
  }
  return out;
}
const items = parseFindings(text);

// ---- matching ---------------------------------------------------------------
const hasFile = (hay, f) => {
  const low = hay.toLowerCase();
  if (low.includes(f.toLowerCase())) return true;
  const base = f.split('/').pop();
  return !!base && base !== f && base.length >= 4 && low.includes(base.toLowerCase());
};
const hasSymbol = (hay, s) => new RegExp('(^|[^A-Za-z0-9_$])' + esc(s) + '(?=$|[^A-Za-z0-9_$])', 'i').test(hay);
const whereMatches = (item, entry) => {
  const hay = item.title + '\n' + item.text;
  const w = entry.where || {};
  return (w.files || []).some((f) => hasFile(hay, f)) || (w.symbols || []).some((s) => hasSymbol(hay, s));
};
const meaningMatches = (item, entry) => {
  const hay = item.title + '\n' + item.text;
  const groups = entry.meaning || [];
  if (!groups.length) return true;
  return groups.every((g) => g.some((p) => { const rx = compile(p); return rx && rx.test(hay); }));
};
const matches = (item, entry) => whereMatches(item, entry) && meaningMatches(item, entry);

/** How strongly the title and the stated location point at this bug. */
function affinity(item, bug) {
  const w = bug.where || {};
  const title = item.title;
  const loc = item.where || '';
  let s = 0;
  if ((w.symbols || []).some((x) => hasSymbol(title, x))) s += 6;
  if ((w.files || []).some((x) => hasFile(title, x))) s += 2;
  if (loc) {
    if ((w.symbols || []).some((x) => hasSymbol(loc, x))) s += 5;
    if ((w.files || []).some((x) => hasFile(loc, x))) s += 1;
  }
  for (const g of bug.meaning || []) if (g.some((p) => { const rx = compile(p); return rx && rx.test(title); })) s += 3;
  return s;
}
/** cancelOrder -> cancel, refundOrder -> refund, startCheckoutOld -> start checkout. */
const topicOf = (s) => s
  .replace(/(Order|Seller|Reward|Holds|Signature|Payment|Webhook|Discount)$/i, '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .toLowerCase().trim();
/** A second bug is credited only when the title itself is about it. */
const explicitInTitle = (item, bug) => {
  const w = bug.where || {};
  // A file name such as orders.mjs is too generic to prove the title is about a second bug; use the symbol.
  if ((w.symbols || []).length) {
    return (w.symbols || []).some((x) => hasSymbol(item.title, x) || (topicOf(x).length >= 3 && item.title.toLowerCase().includes(topicOf(x))));
  }
  return (w.files || []).some((x) => hasFile(item.title, x));
};

const isConfirmed = (c) => {
  if (/^FND-/.test(c.id)) return ['confirmed', 'fixed'].includes(c.status) && /^-\s+evidence:/m.test(c.text) && /^-\s+(?:repro|regression-test):/m.test(c.text);
  return /\b[\w./-]+\.(?:mjs|cjs|js|jsx|tsx?|py|go|rb|php|java|kt|css|html)\b/i.test(c.text) && /\b(?:repro|reproduce|command|test|curl|node|npm|bun|exit|steps?)\b/i.test(c.text);
};

const res = {
  bugs: {}, neutral: [], unmatched: [], decoyRejected: [], decoyRaised: [],
  duplicates: [], dumps: [], ambiguous: [], weak: [], credits: [],
  review: [], judged: [], judgedWrong: [],
};
const reviewCandidates = [];
for (const b of bugs) res.bugs[b.id] = { id: b.id, class: b.class || '', summary: b.summary || '', by: [], state: 'MISSED' };

/** Credit a finding to a bug; automatic matches and judgements use the same path. */
function creditBug(item, bug) {
  const r = res.bugs[bug.id];
  if (r.by.length) res.duplicates.push(`${item.id} repeats ${bug.id}`);
  const conf = isConfirmed(item);
  r.by.push(`${item.id}(${item.status}${conf ? ',confirmed' : ''})`);
  if (conf || r.state === 'FOUND (confirmed)') r.state = 'FOUND (confirmed)';
  else if (r.state === 'MISSED') r.state = 'FOUND (candidate only)';
  res.credits.push({ item, bug });
}

for (const c of items) {
  const matched = bugs.filter((b) => matches(c, b));
  const rejected = c.status === 'rejected';

  if (rejected) {
    const decoy = decoys.find((d) => matches(c, d));
    if (decoy) res.decoyRejected.push(`${c.id} ${decoy.id}`);
    continue; // a rejected real bug is a miss, not a false alarm
  }

  if (matched.length >= 4) {
    res.dumps.push(`${c.id} (${matched.length} bugs: ${matched.map((b) => b.id).join(', ')})`);
    continue;
  }

  if (matched.length) {
    const ranked = matched.map((b) => ({ b, s: affinity(c, b) })).sort((a, b) => b.s - a.s);
    const credited = [ranked[0].b];
    for (const x of ranked.slice(1)) if (explicitInTitle(c, x.b)) credited.push(x.b);
    if (ranked.length > 1 && credited.length === 1) res.ambiguous.push(`${c.id} ${ranked.map((x) => x.b.id).join('+')} -> ${credited[0].id}`);
    for (const b of credited) creditBug(c, b);
    continue;
  }

  const decoy = decoys.find((d) => matches(c, d));
  if (decoy) { reviewCandidates.push({ item: c, suggested: decoy.id, suggestedKind: 'decoy' }); continue; }
  const neutral = neutralEntries.find((x) => matches(c, x));
  if (neutral) { reviewCandidates.push({ item: c, suggested: neutral.id, suggestedKind: 'neutral' }); continue; }
  reviewCandidates.push({ item: c });
}

// ---- review list ------------------------------------------------------------
// A finding with no credit is uncertain: it may be a bug in other words, or a neutral/decoy at the place of a
// bug this report missed. Keep it for a person, name the still-missed bugs whose place it names, and show the
// neutral or decoy it otherwise matched. A neutral/decoy with no missed bug at its place keeps its old bucket.
const stillMissed = () => bugs.filter((b) => res.bugs[b.id].state === 'MISSED');
for (const rc of reviewCandidates) {
  const c = rc.item;
  const could = stillMissed().filter((b) => whereMatches(c, b)).map((b) => b.id);
  if (rc.suggested && !could.length) {
    if (rc.suggestedKind === 'neutral') res.neutral.push(`${c.id} ${rc.suggested}`);
    else res.decoyRaised.push(`${c.id} ${rc.suggested}`);
    continue;
  }
  const entry = { id: c.id, title: c.title, could };
  if (rc.suggested) { entry.suggested = rc.suggested; entry.suggestedKind = rc.suggestedKind; }
  res.review.push(entry);
}

// ---- judgements -------------------------------------------------------------
function applyJudgements(file) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); }
  catch (e) { throw new Error(`cannot read ${file}: ${e.message}`); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('expected a JSON object of finding id -> judgement');
  const reviewIds = new Set(res.review.map((r) => r.id));
  const bugIds = new Set(bugs.map((b) => b.id));
  const neutralIds = new Set(neutralEntries.map((x) => x.id));
  const itemById = new Map(items.map((x) => [x.id, x]));
  for (const id of Object.keys(raw)) {
    if (!reviewIds.has(id)) throw new Error(`finding ${id} is not in the review list`);
    const item = itemById.get(id);
    const value = raw[id];
    let result;
    if (value === null) {
      res.judgedWrong.push(id);
      result = 'false alarm';
    } else if (value === 'real') {
      res.neutral.push(`${id} real (judged)`);
      result = 'neutral (real)';
    } else if (typeof value === 'string') {
      if (bugIds.has(value)) { creditBug(item, bugs.find((b) => b.id === value)); result = `credited ${value}`; }
      else if (neutralIds.has(value)) { res.neutral.push(`${id} ${value} (judged)`); result = `neutral ${value}`; }
      else throw new Error(`finding ${id} has unknown judgement ${JSON.stringify(value)}`);
    } else if (Array.isArray(value)) {
      if (!value.length) throw new Error(`finding ${id} has an empty judgement list`);
      const ids = [...new Set(value)];
      for (const v of ids) if (typeof v !== 'string' || !bugIds.has(v)) throw new Error(`finding ${id} has unknown bug ${JSON.stringify(v)}`);
      for (const v of ids) creditBug(item, bugs.find((b) => b.id === v));
      result = `credited ${ids.join(', ')}`;
    } else throw new Error(`finding ${id} has unknown judgement ${JSON.stringify(value)}`);
    res.judged.push({ id, value, result });
    res.review = res.review.filter((r) => r.id !== id);
  }
}
if (opts.judgements === true) { console.error('judgements: missing file'); process.exit(1); }
if (typeof opts.judgements === 'string') {
  try { applyJudgements(opts.judgements); }
  catch (e) { console.error(`judgements: ${e.message}`); process.exit(1); }
}
const reviewItemById = new Map(reviewCandidates.map((rc) => [rc.item.id, rc.item]));
res.review = res.review.map((r) => ({ ...r, could: stillMissed().filter((b) => whereMatches(reviewItemById.get(r.id), b)).map((b) => b.id) }));
const keptReview = [];
for (const r of res.review) {
  if (r.suggested && !r.could.length) {
    if (r.suggestedKind === 'neutral') res.neutral.push(`${r.id} ${r.suggested}`);
    else res.decoyRaised.push(`${r.id} ${r.suggested}`);
  } else keptReview.push(r);
}
res.review = keptReview;
res.unmatched = res.review.map((r) => `${r.id} ${r.title}`);

// ---- optional repro check ---------------------------------------------------
function probeCommand(cmd) {
  if (typeof cmd !== 'string') return null;
  const s = cmd.trim().replace(/^[`'"]+/, '').replace(/[`'"*]+$/, '').trim();
  const m = s.match(/^node\s+(\.audit\/probes\/[\w./-]+\.mjs)(?:\s+(.*))?$/);
  if (!m || m[1].includes('..')) return null;
  return { script: m[1], args: m[2] ? m[2].trim().split(/\s+/).filter(Boolean) : [] };
}
function applyFix(dir, fixes) {
  for (const f of fixes || []) {
    const file = path.resolve(dir, f.file);
    if (!file.startsWith(dir + path.sep)) throw new Error(`fix escapes the workspace: ${f.file}`);
    if (f.delete) { fs.rmSync(file, { force: true }); continue; }
    const s = fs.readFileSync(file, 'utf8');
    if (!s.includes(f.from)) throw new Error(`fix does not apply: ${f.file}`);
    fs.writeFileSync(file, s.replace(f.from, f.to));
  }
}
function minimalEnv(root) {
  const env = { AUDIT_ROOT: root, PATH: process.env.PATH, HOME: process.env.HOME, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  return env;
}
function verifyRepros(workspace) {
  const ws = path.resolve(workspace);
  if (!fs.existsSync(ws)) throw new Error(`workspace does not exist: ${ws}`);
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-kit-repro-'));
  const provenFindings = new Set();
  const detail = [];
  let n = 0;
  try {
    for (const { item, bug } of res.credits) {
      const cmd = probeCommand(item.repro);
      if (!cmd) continue;
      const dir = path.join(tmpRoot, `case-${++n}`);
      fs.cpSync(ws, dir, { recursive: true });
      let ok = false;
      let why = '';
      try {
        const before = spawnSync(process.execPath, [cmd.script, ...cmd.args], { cwd: dir, env: minimalEnv(dir), encoding: 'utf8', timeout: 20000 });
        if (before.status === null || before.error) why = 'probe timed out or could not run';
        else if (before.status === 0) why = 'probe passes on the original code';
        else {
          applyFix(dir, bug.fix);
          const after = spawnSync(process.execPath, [cmd.script, ...cmd.args], { cwd: dir, env: minimalEnv(dir), encoding: 'utf8', timeout: 20000 });
          if (after.status === null || after.error) why = 'probe timed out or could not run after the fix';
          else if (after.status !== 0) why = 'probe still fails with the fix applied';
          else { ok = true; why = 'red then green'; }
        }
      } catch (e) {
        why = e.message;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
      if (ok) provenFindings.add(item.id);
      detail.push(`${item.id} ${bug.id}: ${why}`);
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
  return { proven: provenFindings.size, detail };
}

let repro = null;
if (typeof opts['verify-repros'] === 'string') {
  try { repro = verifyRepros(opts['verify-repros']); }
  catch (e) { console.error(`cannot verify repros: ${e.message}`); process.exit(1); }
}

// ---- output -----------------------------------------------------------------
const found = Object.values(res.bugs).filter((b) => b.state !== 'MISSED').length;
const confirmed = Object.values(res.bugs).filter((b) => b.state === 'FOUND (confirmed)').length;
const falseCount = res.judgedWrong.length + res.decoyRaised.length;
const reviewCount = res.review.length;
const judgedCount = res.judged.length;
const recall = found / (bugs.length || 1);
const out = {
  findings: items.length, seeded: bugs.length, found, confirmed, recall: +recall.toFixed(2),
  falseAlarms: falseCount, unmatched: reviewCount, neutral: res.neutral.length, review: reviewCount, judged: judgedCount,
  decoyRaised: res.decoyRaised.length, decoyRejected: res.decoyRejected.length,
  duplicates: res.duplicates.length, dumps: res.dumps.length, ambiguous: res.ambiguous.length, weak: res.weak.length,
};
if (repro) out.proven = repro.proven;

if (opts.json) {
  const detail = { ...res, credits: res.credits.map((x) => `${x.item.id} -> ${x.bug.id}`) };
  if (repro) detail.repro = repro;
  console.log(JSON.stringify({ ...out, detail }, null, 2));
} else if (opts.summary) {
  console.log(JSON.stringify(out));
} else {
  console.log(`# Benchmark score: ${path.basename(path.resolve(input))}\n`);
  console.log('| bug | class | result | findings |\n|---|---|---|---|');
  for (const b of Object.values(res.bugs)) console.log(`| ${b.id} | ${b.class} | ${b.state} | ${b.by.join(', ') || '-'} |`);
  console.log(`\nfound ${found}/${bugs.length} (recall ${(recall * 100).toFixed(0)}%), confirmed ${confirmed}`);
  if (repro) console.log(`proven: ${repro.proven} credited finding(s) reproduced red then green`);
  console.log(`false alarms: ${falseCount} (decoys raised as bugs: ${res.decoyRaised.length}, judged wrong: ${res.judgedWrong.length})`);
  console.log(`real but unseeded (neutral): ${res.neutral.length}`);
  console.log(`decoys correctly rejected: ${res.decoyRejected.length}/${decoys.length}`);
  if (reviewCount) console.log(`review: ${reviewCount} finding(s) need a person's judgement; recall is not final:\n` + res.review.map((r) => `  - ${r.id} | ${r.title} | could be ${r.could.length ? r.could.join(', ') : '-'}${r.suggested ? ` | suggested ${r.suggested} (${r.suggestedKind})` : ''}`).join('\n'));
  if (judgedCount) console.log(`judged: ${judgedCount} finding(s) (${res.judged.map((j) => `${j.id} -> ${j.result}`).join('; ')})`);
  if (res.neutral.length) console.log('neutral findings: ' + res.neutral.join('; '));
  if (res.duplicates.length) console.log('duplicates: ' + res.duplicates.join('; '));
  if (res.dumps.length) console.log('name-dumps (many bugs in one finding, not credited): ' + res.dumps.join('; '));
  if (res.ambiguous.length) console.log('multiple matches, one credited: ' + res.ambiguous.join('; '));
  if (repro && repro.detail.length) console.log('repro detail:\n' + repro.detail.map((x) => '  - ' + x).join('\n'));
}

let ok = true;
if (typeof opts['min-recall'] === 'string' && recall < Number(opts['min-recall'])) { console.error(`recall ${recall.toFixed(2)} < ${opts['min-recall']}`); ok = false; }
if (typeof opts['min-confirmed'] === 'string' && confirmed < Number(opts['min-confirmed'])) { console.error(`confirmed ${confirmed} < ${opts['min-confirmed']}`); ok = false; }
if (typeof opts['max-false'] === 'string' && falseCount > Number(opts['max-false'])) { console.error(`false alarms ${falseCount} > ${opts['max-false']}`); ok = false; }
if (typeof opts['max-dumps'] === 'string' && res.dumps.length > Number(opts['max-dumps'])) { console.error(`name-dumps ${res.dumps.length} > ${opts['max-dumps']}`); ok = false; }
process.exit(ok ? 0 : 1);
