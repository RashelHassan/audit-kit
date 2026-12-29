// Shared helpers for the audit-kit scripts. Zero dependencies, Node 18+ (also runs on Bun).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.turbo', '.cache',
  'coverage', 'vendor', '__pycache__', '.venv', 'venv', 'target', '.audit', 'e2e-out',
  'playwright-report', 'test-results', '.wrangler', '.vercel', '.output', 'dev-dist', '.expo', '.dart_tool', 'Pods',
]);
const SKIP_FILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb']);
const MAX_BYTES = 1024 * 1024;

/** Forward-slash path so reports look the same on every OS. */
export const posix = (p) => p.split(path.sep).join('/');

/** Simple argv parser: positionals + --key value + --flag. */
export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { args[key] = next; i++; } else args[key] = true;
    } else args._.push(a);
  }
  return args;
}

/** Recursively list files under dir (absolute paths), skipping junk, big and binary files. */
export function walk(dir, { filter } = {}) {
  const out = [];
  const visit = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) visit(full); continue; }
      if (!e.isFile() || SKIP_FILES.has(e.name)) continue;
      if (filter && !filter(full)) continue;
      let st; try { st = fs.statSync(full); } catch { continue; }
      if (st.size > MAX_BYTES) continue;
      out.push(full);
    }
  };
  visit(dir);
  return out;
}

const textCache = new Map();
/** Read a text file; returns '' for unreadable or binary files. Cached. */
export function readText(file) {
  if (textCache.has(file)) return textCache.get(file);
  let text = '';
  try {
    const buf = fs.readFileSync(file);
    const head = buf.subarray(0, 4096);
    text = head.includes(0) ? '' : buf.toString('utf8');
  } catch { /* unreadable */ }
  textCache.set(file, text);
  return text;
}

/** 1-based line number of a character index. */
export function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

/** Every git call is bounded: a stalled network must fail the check, not hang the audit. */
const GIT_TIMEOUT_MS = Number(process.env.AUDIT_GIT_TIMEOUT_MS) || 30000;

/** Run git in a repo; '' on any failure (git missing, not a repo, timeout...). */
export function git(repo, args) {
  try {
    return execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024, timeout: GIT_TIMEOUT_MS }).trim();
  } catch { return ''; }
}

/** Find repos under root: dirs with .git (depth <= depth). If none, root is one pseudo-repo. */
export function findRepos(root, depth = 2) {
  root = path.resolve(root);
  const hasGit = (d) => fs.existsSync(path.join(d, '.git'));
  const found = [];
  const visit = (d, level) => {
    if (hasGit(d)) { found.push(d); return; }
    if (level >= depth) return;
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) if (e.isDirectory() && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) visit(path.join(d, e.name), level + 1);
  };
  visit(root, 0);
  return found.length ? found : [root];
}

/** Repo-relative, forward-slash display path: "repoName/rel/path". */
export const shown = (repo, file) => `${path.basename(repo)}/${posix(path.relative(repo, file))}`;

/** Keep audit output out of the app's git history: add `.audit/` to the repo's local-only exclude file
 *  (never committed, never shared). No-op when not in a git repo or already excluded. */
export function ignoreAuditLocally(dir) {
  try {
    const parts = path.resolve(dir).split(path.sep); const i = parts.lastIndexOf('.audit'); if (i < 0) return;
    const parent = parts.slice(0, i).join(path.sep) || path.sep;
    const run = (a) => execFileSync('git', a, { cwd: parent, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: GIT_TIMEOUT_MS }).trim();
    if (run(['rev-parse', '--is-inside-work-tree']) !== 'true') return;
    try { run(['check-ignore', '-q', '.audit/x']); return; } catch { /* not ignored yet */ }
    const ex = path.resolve(parent, run(['rev-parse', '--git-path', 'info/exclude']));
    fs.mkdirSync(path.dirname(ex), { recursive: true });
    const cur = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
    if (!/^\/?\.audit\/?\s*$/m.test(cur)) fs.appendFileSync(ex, (cur && !cur.endsWith('\n') ? '\n' : '') + '.audit/\n');
  } catch { /* best effort */ }
}
export function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); ignoreAuditLocally(dir); return dir; }

export function writeOut(dir, name, text) {
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, name), text);
}

export const CODE_EXT = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go|rb|php|java|kt|rs|dart|html|css|scss)$/i;
export const isTest = (p) => /(?:\.|_)(?:test|spec)\.[a-z]+$|(?:^|\/)(?:__tests__|tests?|e2e)\//i.test(posix(p));

export const cap = (list, n, more = (k) => `+${k} more`) => list.length > n ? [...list.slice(0, n), more(list.length - n)] : list;
export const mdTable = (head, rows) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, '\\|')).join(' | ')} |`).join('\n')}\n`;
