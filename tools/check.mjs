#!/usr/bin/env node
// check.mjs - validates the kit: SKILL.md frontmatter (portable rules), referenced scripts/references exist,
// every script parses, copies are in sync with core/. Exit 1 on errors.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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
  for (const m of text.matchAll(/<skill>\/(scripts\/[\w./-]+\.mjs)/g)) if (!fs.existsSync(path.join(dir, m[1]))) err(`${name}: references missing ${m[1]}`);
  for (const m of text.matchAll(/`(references\/[\w./-]+\.md)`/g)) if (!fs.existsSync(path.join(dir, m[1]))) err(`${name}: references missing ${m[1]}`);
  const sd = path.join(dir, 'scripts');
  if (fs.existsSync(sd)) for (const f of walk(sd)) if (f.endsWith('.mjs')) { try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { err(`${name}: syntax error in ${path.relative(kit, f)}`); } }
}
// sync check
const pairs = [['core/scripts/lib/common.mjs', 'skills/audit-hunt/scripts/lib/common.mjs'], ['core/FORMATS.md', 'skills/audit-run/references/formats.md'], ['core/scripts/validate.mjs', 'skills/audit-fix/scripts/validate.mjs'], ['core/ui-scripts/shoot.mjs', 'skills/ui-fix/scripts/shoot.mjs']];
for (const [a, b] of pairs) if (fs.readFileSync(path.join(kit, a), 'utf8') !== fs.readFileSync(path.join(kit, b), 'utf8')) err(`out of sync: ${b} differs from ${a} (run node tools/sync.mjs)`);
function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); }
console.log(`checked ${names.length} skills: ${names.join(', ')}`);
errors.forEach((e) => console.log('ERROR ' + e));
console.log(errors.length ? `FAILED (${errors.length})` : 'OK');
process.exit(errors.length ? 1 : 0);
