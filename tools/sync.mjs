#!/usr/bin/env node
// sync.mjs - copy shared sources (core/) into each skill folder so every skill is self-contained.
// Edit files in core/ (scripts, FORMATS.md), never the copies inside skills/. Run: node tools/sync.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAN, filesFor } from './plan.mjs';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

let n = 0, removed = 0;
for (const name of Object.keys(PLAN)) {
  const want = filesFor(name);
  for (const [rel, src] of Object.entries(want)) { copy(path.join(kit, src), path.join(kit, 'skills', name, rel)); n++; }
  // A script the plan no longer lists must not linger in the shipped skill.
  const sd = path.join(kit, 'skills', name, 'scripts');
  if (!fs.existsSync(sd)) continue;
  const keep = new Set(Object.keys(want).filter((r) => r.startsWith('scripts/')).map((r) => path.join(kit, 'skills', name, r)));
  for (const f of walk(sd)) if (!keep.has(f)) { fs.rmSync(f); removed++; }
  pruneEmpty(sd);
}
function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); }
function pruneEmpty(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) { const p = path.join(d, e.name); pruneEmpty(p); if (!fs.readdirSync(p).length) fs.rmdirSync(p); } }
console.log(`synced ${n} files into skills/${removed ? `, removed ${removed} orphan script file(s)` : ''}`);
