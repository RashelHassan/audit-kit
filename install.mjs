#!/usr/bin/env node
// install.mjs - copy the skills into the skills folder of your agent harness(es). Zero dependencies.
//   node install.mjs                       auto-detect harnesses in your home folder, install globally
//   node install.mjs --harness claude --scope project      into ./.claude/skills of the current folder
//   node install.mjs --harness agents      universal folder (Codex, pi, Gemini CLI, Cursor, Copilot, OpenCode project, ...)
//   node install.mjs --target <dir>        any other harness: copy into <dir> (its skills folder)
//   options: --only audit|ui   --link (symlink instead of copy)   --dry   --uninstall   --list
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const kit = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const args = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const n = argv[i + 1]; if (n && !n.startsWith('--')) { args[argv[i].slice(2)] = n; i++; } else args[argv[i].slice(2)] = true; }
const home = os.homedir();
const cwd = process.cwd();

// Paths follow the skills-folder conventions documented by each tool / the open Agent Skills layout.
const HARNESS = {
  claude: { label: 'Claude Code', global: path.join(home, '.claude', 'skills'), project: path.join(cwd, '.claude', 'skills'), detect: path.join(home, '.claude'), use: 'type /audit-run or say: "use the audit-run skill on <folder>"' },
  agents: { label: 'Universal .agents folder (Codex, pi, Gemini CLI, Cursor, Copilot, Amp, Cline...)', global: path.join(home, '.agents', 'skills'), project: path.join(cwd, '.agents', 'skills'), detect: path.join(home, '.agents'), use: 'say: "use the audit-run skill on <folder>"' },
  codex: { label: 'Codex', global: path.join(home, '.agents', 'skills'), project: path.join(cwd, '.agents', 'skills'), detect: path.join(home, '.codex'), use: 'say: "use the audit-run skill on <folder>" (or $audit-run)' },
  opencode: { label: 'OpenCode', global: path.join(home, '.config', 'opencode', 'skills'), project: path.join(cwd, '.agents', 'skills'), detect: path.join(home, '.config', 'opencode'), use: 'say: "use the audit-run skill on <folder>"' },
  pi: { label: 'pi', global: path.join(home, '.pi', 'agent', 'skills'), project: path.join(cwd, '.pi', 'skills'), detect: path.join(home, '.pi'), use: 'say: "use the audit-run skill on <folder>" (or /skill:audit-run)' },
  commandcode: { label: 'Command Code', global: path.join(home, '.commandcode', 'skills'), project: path.join(cwd, '.commandcode', 'skills'), detect: path.join(home, '.commandcode'), use: 'say: "use the audit-run skill on <folder>"' },
};
if (args.help) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 9).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  console.log('\nHarnesses:', Object.keys(HARNESS).join(', '), '\nAnything else (DeepSeek harness, DeepAI, ...): use --target <its skills folder>, or use PLAYBOOK-bughunt.md / PLAYBOOK-ui.md as plain instructions (see README).');
  process.exit(0);
}

const all = fs.readdirSync(path.join(kit, 'skills')).filter((d) => fs.existsSync(path.join(kit, 'skills', d, 'SKILL.md')));
const skills = all.filter((s) => !args.only || (args.only === 'audit' ? s.startsWith('audit-') : args.only === 'ui' ? s.startsWith('ui-') : s === args.only));
if (args.list) { console.log(skills.join('\n')); process.exit(0); }
const scope = args.scope === 'project' ? 'project' : 'global';

let targets = [];
if (args.target && args.target !== true) targets.push({ key: 'custom', label: 'custom folder', dir: path.resolve(args.target), use: 'say: "use the audit-run skill on <folder>"' });
else {
  let keys = args.harness && args.harness !== true ? (args.harness === 'all' ? Object.keys(HARNESS) : String(args.harness).split(',')) : Object.entries(HARNESS).filter(([, h]) => fs.existsSync(h.detect)).map(([k]) => k);
  if (!keys.length) { console.log('No harness detected in your home folder. Pick one with --harness (' + Object.keys(HARNESS).join(', ') + ') or use --target <skills folder>.'); process.exit(1); }
  for (const k of keys) { if (!HARNESS[k]) { console.log(`Unknown harness "${k}". Known: ${Object.keys(HARNESS).join(', ')}`); process.exit(1); } targets.push({ key: k, ...HARNESS[k], dir: HARNESS[k][scope] }); }
  const seen = new Set(); targets = targets.filter((t) => (seen.has(t.dir) ? false : seen.add(t.dir)));
}

// Never destroy local edits: an existing skill folder that differs from the one being installed is moved to a backup
// folder (next to the skills folder, so a harness does not load it as a skill) before it is replaced or removed.
const treeHash = (d) => { const h = crypto.createHash('sha1'); const walk = (x, rel) => { for (const e of fs.readdirSync(x, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const f = path.join(x, e.name); if (e.isDirectory()) walk(f, rel + e.name + '/'); else h.update(rel + e.name + '\0').update(fs.readFileSync(f)); } }; walk(d, ''); return h.digest('hex'); };
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
function backupIfModified(to, from, tdir, name) {
  let st; try { st = fs.lstatSync(to); } catch { return ''; }
  if (st.isSymbolicLink() || !st.isDirectory()) return '';
  try { if (treeHash(to) === treeHash(from)) return ''; } catch { /* unreadable: back up to be safe */ }
  const dest = path.join(path.dirname(tdir), '.audit-kit-backup', stamp, name);
  fs.mkdirSync(path.dirname(dest), { recursive: true }); copyDir(to, dest); return dest;
}
function copyDir(from, to) { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name), b = path.join(to, e.name); if (e.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b); } }
for (const t of targets) {
  console.log(`\n${t.label}: ${t.dir}`);
  for (const s of skills) {
    const from = path.join(kit, 'skills', s); const to = path.join(t.dir, s);
    if (args.uninstall) { if (fs.existsSync(to)) { let bk = ''; if (!args.dry) { bk = backupIfModified(to, from, t.dir, s); fs.rmSync(to, { recursive: true, force: true }); } console.log(`  removed ${s}${bk ? `  (local changes saved to ${bk})` : ''}`); } continue; }
    if (args.dry) { let note = ''; try { if (fs.existsSync(to) && !fs.lstatSync(to).isSymbolicLink() && treeHash(to) !== treeHash(from)) note = '  (existing copy has local changes: it would be backed up first)'; } catch { /* ignore */ } console.log(`  [dry] ${args.link ? 'link' : 'copy'} ${s}${note}`); continue; }
    fs.mkdirSync(t.dir, { recursive: true }); const bk = backupIfModified(to, from, t.dir, s); fs.rmSync(to, { recursive: true, force: true });
    if (bk) console.log(`  !! ${s} had local changes; the old copy was saved to ${bk}`);
    let mode = 'copied';
    if (args.link) { try { fs.symlinkSync(from, to, 'dir'); mode = 'linked'; } catch { copyDir(from, to); mode = 'copied (link not allowed here)'; } } else copyDir(from, to);
    console.log(`  ${mode} ${s}`);
  }
  if (!args.uninstall) console.log(`  use: ${t.use}`);
}
if (!args.uninstall && !args.dry) console.log('\nNeeds Node 18+ (or Bun) for the scripts. UI screenshots also need: npm i -D playwright axe-core && npx playwright install chromium\nRestart your agent session so it picks up the new skills.');
