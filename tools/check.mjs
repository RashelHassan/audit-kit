#!/usr/bin/env node
// check.mjs - validates the kit: SKILL.md frontmatter (portable rules), every file a skill ships matches
// tools/plan.mjs and core/, no orphans, every script parses, every script a doc cites is shipped. Exit 1 on errors.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PLAN, filesFor } from './plan.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = []; const err = (m) => errors.push(m);
const skillsDir = path.join(kit, 'skills');
const names = fs.readdirSync(skillsDir).filter((d) => fs.statSync(path.join(skillsDir, d)).isDirectory());
for (const name of names) {
  const dir = path.join(skillsDir, name); const file = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(file)) { err(`${name}: SKILL.md missing`); continue; }
  const text = fs.readFileSync(file, 'utf8');
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) { err(`${name}: no frontmatter`); continue; }
  const keys = Object.fromEntries(fm[1].split('\n').map((l) => { const m = l.match(/^([\w-]+):\s*(.*)$/); return m ? [m[1], m[2]] : []; }).filter((x) => x.length));
  if (keys.name !== name) err(`${name}: frontmatter name "${keys.name}" must equal the folder name`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(keys.name || '') || (keys.name || '').length > 64) err(`${name}: name must be lowercase a-z 0-9 hyphens, <= 64 chars`);
  if (!keys.description || keys.description.length > 1024) err(`${name}: description missing or over 1024 chars (${(keys.description || '').length})`);
  if (/[<>]/.test(keys.description || '')) err(`${name}: description must not contain angle brackets`);
  for (const k of Object.keys(keys)) if (!['name', 'description'].includes(k)) err(`${name}: extra frontmatter key "${k}" (keep only name + description for portability)`);
  if (text.split('\n').length > 250) err(`${name}: SKILL.md over 250 lines`);
  // Every script a doc cites must be shipped with this skill, whether it is written "<skill>/scripts/x.mjs" or "scripts/x.mjs".
  const docs = [file, ...(fs.existsSync(path.join(dir, 'references')) ? walk(path.join(dir, 'references')).filter((f) => f.endsWith('.md')) : [])];
  for (const doc of docs) for (const m of fs.readFileSync(doc, 'utf8').matchAll(/(?<![\w/.-])(?:<skill>\/)?(scripts\/[\w./-]+\.mjs)/g)) {
    if (!fs.existsSync(path.join(dir, m[1]))) err(`${name}: ${path.basename(doc)} cites ${m[1]}, which this skill does not ship`);
  }
  for (const m of text.matchAll(/`(references\/[\w./-]+\.md)`/g)) if (!fs.existsSync(path.join(dir, m[1]))) err(`${name}: references missing ${m[1]}`);
  const sd = path.join(dir, 'scripts');
  // The shipped tree must equal the plan: nothing missing, nothing drifted, nothing orphaned.
  if (!PLAN[name]) err(`${name}: not listed in tools/plan.mjs (add it, or remove the folder)`);
  else {
    const expected = filesFor(name);
    for (const [rel, src] of Object.entries(expected)) {
      const f = path.join(dir, rel);
      if (!fs.existsSync(f)) { err(`${name}: missing ${rel} (sync copies it from ${src})`); continue; }
      if (fs.readFileSync(f, 'utf8') !== fs.readFileSync(path.join(kit, src), 'utf8')) err(`${name}: ${rel} differs from ${src} (run node tools/sync.mjs)`);
    }
    if (fs.existsSync(sd)) for (const f of walk(sd)) {
      const rel = path.relative(dir, f).split(path.sep).join('/');
      if (!expected[rel]) err(`${name}: orphan ${rel} (not in tools/plan.mjs: remove it, or add it to the plan)`);
    }
  }
  if (fs.existsSync(sd)) for (const f of walk(sd)) if (f.endsWith('.mjs')) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { err(`${name}: syntax error in ${path.relative(kit, f)}`); }
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:^|\s)(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/gm)) {
      if (!fs.existsSync(path.resolve(path.dirname(f), m[1]))) err(`${name}: ${path.relative(dir, f).split(path.sep).join('/')} imports ${m[1]}, which this skill does not ship`);
    }
  }
}
// The two shared libs are shipped as one file (a UI skill gets the ui-scripts copy); they must not drift apart.
const libA = path.join(kit, 'core/scripts/lib/common.mjs'), libB = path.join(kit, 'core/ui-scripts/lib/common.mjs');
if (fs.readFileSync(libA, 'utf8') !== fs.readFileSync(libB, 'utf8')) err('core/scripts/lib/common.mjs and core/ui-scripts/lib/common.mjs differ (skills ship one copy; keep them identical)');
// Docs: local links resolve; generated playbooks contain no unresolved <skill>/ file pointers.
for (const f of ['README.md', 'AGENTS.snippet.md']) {
  const p = path.join(kit, f); if (!fs.existsSync(p)) continue;
  for (const m of fs.readFileSync(p, 'utf8').matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const u = m[1]; if (/^(?:https?:|mailto:|#)/.test(u)) continue;
    let target; try { target = decodeURIComponent(u.split('#')[0]); } catch { target = u.split('#')[0]; }
    if (!fs.existsSync(path.join(kit, target))) err(`${f}: link target ${u} does not exist`);
  }
}
for (const f of ['PLAYBOOK-bughunt.md', 'PLAYBOOK-ui.md']) {
  const p = path.join(kit, f); if (!fs.existsSync(p)) continue;
  for (const m of fs.readFileSync(p, 'utf8').matchAll(/<skill>\/(?:scripts|references)\//g)) err(`${f}: unresolved ${m[0]} (build-playbook should rewrite it)`);
}
function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); }
console.log(`checked ${names.length} skills: ${names.join(', ')}`);
errors.forEach((e) => console.log('ERROR ' + e));
console.log(errors.length ? `FAILED (${errors.length})` : 'OK');
process.exit(errors.length ? 1 : 0);
