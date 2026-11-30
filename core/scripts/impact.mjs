#!/usr/bin/env node
// impact.mjs - blast radius of a change: who uses this file / symbol / string, across all repos.
// Run it BEFORE every fix and re-check everything on its RE-CHECK LIST afterwards.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, walk, readText, findRepos, posix, lineOf, writeOut, cap, CODE_EXT, isTest } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || args._.length < 2) {
  console.log('Usage: node impact.mjs <root> <target> [--kind auto|symbol|file|string] [--out dir] [--max 5]\n<target> is a file path, a symbol name, or a literal string (route, collection name, env var).\nOutput: stdout and <out>/impact/impact-<target>.md (default out: <root>/.audit)');
  process.exit(args.help ? 0 : 1);
}
const root = path.resolve(args._[0]);
const target = args._[1];
const out = path.resolve(args.out || path.join(root, '.audit'));
const MAX = Number(args.max || 5);
const repos = findRepos(root);
const rname = (r) => path.basename(r);
const all = repos.flatMap((repo) => walk(repo, { filter: (f) => CODE_EXT.test(f) || /\.rules$/.test(f) }).map((f) => ({ repo, f, rel: posix(path.relative(repo, f)), text: readText(f) })).filter((x) => x.text));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Resolve the target as a file, if it is one.
let file = null;
for (const base of [process.cwd(), root, ...repos]) { const p = path.resolve(base, target); if (fs.existsSync(p) && fs.statSync(p).isFile()) { file = p; break; } }
let kind = args.kind && args.kind !== true ? args.kind : (file ? 'file' : (/^[A-Za-z_$][\w$]*$/.test(target) ? 'symbol' : 'string'));
const label = (x, idx) => `${rname(x.repo)}/${x.rel}:${lineOf(x.text, idx)}`;
const lines = [];
const direct = new Map(); const cross = new Map(); const tests = new Set();
let home = null;

function addHit(x, idx) {
  const key = `${rname(x.repo)}/${x.rel}`;
  const arr = direct.get(key) || []; if (arr.length < MAX) arr.push(lineOf(x.text, idx)); direct.set(key, arr);
  if (isTest(x.rel)) tests.add(key);
  if (home && x.repo !== home) cross.set(key, arr);
}

if (kind === 'file') {
  const fx = all.find((x) => x.f === file); home = fx ? fx.repo : repos.find((r) => file.startsWith(r)) || null;
  const text = readText(file); const base = path.basename(file).replace(/\.[^.]+$/, '');
  const exported = new Set();
  for (const m of text.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/g)) exported.add(m[1]);
  for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) m[1].split(',').forEach((s) => { const n = s.trim().split(/\s+as\s+/).pop(); if (n) exported.add(n); });
  for (const m of text.matchAll(/^(?:def|class)\s+([A-Za-z_]\w*)/gm)) exported.add(m[1]);
  for (const m of text.matchAll(/^func\s+([A-Z]\w*)/gm)) exported.add(m[1]);
  lines.push(`Defined at: ${home ? rname(home) + '/' : ''}${posix(path.relative(home || root, file))}`, `Exports (${exported.size}): ${cap([...exported], 25).join(', ') || '-'}`, '');
  // importers: any file that mentions the basename inside an import/require/from/path string
  const impRe = new RegExp(`(?:from|import|require\\(|import\\()\\s*['"\`][^'"\`]*\\b${esc(base)}(?:\\.[a-z]+)?['"\`]`, 'g');
  for (const x of all) { if (x.f === file) continue; impRe.lastIndex = 0; const m = impRe.exec(x.text); if (m) addHit(x, m.index); else if (x.repo !== home && new RegExp(`\\b${esc(path.basename(file))}\\b`).test(x.text)) addHit(x, x.text.indexOf(path.basename(file))); }
  // symbol use counts
  const counts = [];
  for (const sym of exported) { const re = new RegExp(`\\b${esc(sym)}\\b`, 'g'); let n = 0; const where = new Set(); for (const x of all) { if (x.f === file) continue; const k = x.text.match(re); if (k) { n += k.length; where.add(rname(x.repo)); } } counts.push([sym, n, [...where].join(',')]); }
  lines.push('Symbol use outside the file (count, repos):', ...counts.sort((a, b) => b[1] - a[1]).slice(0, 25).map(([s, n, w]) => `- ${s}: ${n}${w ? ' [' + w + ']' : ''}`), '');
} else {
  const re = new RegExp(kind === 'symbol' ? `\\b${esc(target)}\\b` : esc(target), 'g');
  // "home" = repo with the definition-looking line
  const defRe = new RegExp(`(?:function\\*?|class|const|let|var|def|type|interface|enum)\\s+${esc(target)}\\b`);
  const def = all.find((x) => defRe.test(x.text)); if (def) { home = def.repo; const m = defRe.exec(def.text); lines.push(`Defined at: ${label(def, m.index)}`, ''); }
  for (const x of all) { re.lastIndex = 0; let m; while ((m = re.exec(x.text))) addHit(x, m.index); }
}

const fmt = (map) => [...map].map(([k, v]) => `- ${k}: line ${v.join(', ')}`);
lines.push(`Direct users (${direct.size} files):`, ...cap(fmt(direct), 60), '');
lines.push(`CROSS-REPO users (${cross.size} files):`, ...(cross.size ? cap(fmt(cross), 40) : ['- none found']), '');
lines.push(`Tests that touch it (${tests.size}):`, ...(tests.size ? [...tests].slice(0, 40).map((t) => `- ${t}`) : ['- NONE FOUND: write a test before changing this']), '');
const order = [...tests, ...[...direct.keys()].filter((k) => !tests.has(k) && !cross.has(k)), ...cross.keys()];
lines.push('RE-CHECK LIST (tests first, then same-repo users, then other repos):', ...[...new Set(order)].slice(0, 80).map((k, i) => `${i + 1}. ${k}`));
const md = `# Impact of \`${target}\` (${kind})\n\n> Text search, not a type checker: dynamic use (string-built names, reflection) is invisible. Treat gaps as unknown, not safe.\n\n${lines.join('\n')}\n`;
writeOut(path.join(out, 'impact'), `impact-${target.replace(/[^\w.-]+/g, '_').slice(0, 60)}.md`, md);
console.log(md);
