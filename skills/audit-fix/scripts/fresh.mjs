#!/usr/bin/env node
// fresh.mjs: is the code you are about to audit the code that is really on the remote?
// Born from a trial run that audited a stale clone (single-branch refspec, so `git fetch` never moved
// origin/main) and reported bugs that were already fixed on the real main.
//
//   node fresh.mjs <root> [--branch main] [--offline] [--write] [--mark] [--json]
//
// For each repo under <root> it asks the REMOTE (git ls-remote, never the local tracking refs) which
// commit the default branch is at, and compares it with the commit you have checked out.
// Exit codes: 0 all fresh, 2 something is stale/behind/diverged/off-branch, 1 usage error.
// --write records this report in <root>/.audit/fresh.md. --mark records each repo's commit in .audit/audited.json
// (do it when the report is final); delta.mjs uses it to re-audit only what changed afterwards.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs, findRepos, git, ensureDir } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) {
  console.log('Usage: node fresh.mjs <root> [--branch main] [--offline] [--write] [--mark] [--json]\nChecks every repo under <root> against its REAL remote head (git ls-remote) and flags stale, shallow, single-branch, detached or off-branch checkouts.');
  process.exit(args.help ? 0 : 1);
}
const root = path.resolve(args._[0]);
const want = typeof args.branch === 'string' ? args.branch : '';

/** Inspect one repo; returns plain data (use --json to get it from the command line). */
function inspect(repo, { offline = false, branch = '' } = {}) {
  const r = { repo, name: path.basename(repo), flags: [], notes: [], verdict: 'FRESH' };
  r.head = git(repo, ['rev-parse', 'HEAD']);
  if (!r.head) { r.verdict = 'NO-GIT'; r.notes.push('not a git repo or no commits; nothing to compare'); return r; }
  r.branch = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);
  r.origin = git(repo, ['remote', 'get-url', 'origin']);
  r.dirty = git(repo, ['status', '--porcelain']).split('\n').filter(Boolean).length;
  r.shallow = git(repo, ['rev-parse', '--is-shallow-repository']) === 'true';
  r.refspecs = git(repo, ['config', '--get-all', 'remote.origin.fetch']).split('\n').filter(Boolean);
  if (r.branch === 'HEAD') r.flags.push('DETACHED');
  if (r.shallow) r.flags.push('SHALLOW');
  if (r.dirty) r.flags.push(`DIRTY(${r.dirty})`);
  if (!r.origin) { r.verdict = 'NO-REMOTE'; r.notes.push('no origin remote: freshness cannot be checked; record the commit and ask the person if it is the latest'); return r; }
  if (offline) { r.verdict = 'UNCHECKED'; r.notes.push('--offline: remote not asked'); return r; }

  // Ask the remote itself. HEAD symref tells the default branch.
  const sym = git(repo, ['ls-remote', '--symref', 'origin', 'HEAD']);
  if (!sym) { r.verdict = 'UNCHECKED'; r.notes.push('could not reach the remote (network, auth or proxy). Ask the person for the latest commit, or fetch it yourself, then re-run.'); return r; }
  const m = /ref: refs\/heads\/(\S+)\s+HEAD/.exec(sym);
  r.defaultBranch = m ? m[1] : '';
  r.audit = branch || r.defaultBranch;
  const heads = {};
  for (const line of git(repo, ['ls-remote', '--heads', 'origin']).split('\n')) {
    const mm = /^(\w+)\s+refs\/heads\/(.+)$/.exec(line.trim());
    if (mm) heads[mm[2]] = mm[1];
  }
  r.remoteBranches = Object.keys(heads);
  r.remoteHead = heads[r.audit] || '';
  if (!r.remoteHead) { r.verdict = 'NO-BRANCH'; r.notes.push(`remote has no branch "${r.audit}". Remote branches: ${r.remoteBranches.join(', ') || 'none'}`); return r; }

  // The classic trap: the fetch refspec does not cover the audit branch, so `git fetch` never updates it.
  const covers = r.refspecs.some((s) => /\+?refs\/heads\/\*:/.test(s) || s.includes(`refs/heads/${r.audit}:`));
  if (!covers) r.flags.push('REFSPEC-DOES-NOT-COVER-' + r.audit);
  if (r.refspecs.length && !r.refspecs.some((s) => /refs\/heads\/\*:/.test(s))) r.flags.push('SINGLE-BRANCH');
  const tracking = git(repo, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${r.audit}`]);
  if (tracking && tracking !== r.remoteHead) r.flags.push(`TRACKING-REF-STALE(origin/${r.audit}=${tracking.slice(0, 7)})`);

  if (r.branch !== r.audit && r.branch !== 'HEAD') r.flags.push(`NOT-ON-${r.audit}`); // a detached HEAD is judged by its commit alone
  const have = !!git(repo, ['cat-file', '-t', r.remoteHead]);
  if (r.head === r.remoteHead) r.verdict = r.branch === r.audit || r.branch === 'HEAD' ? 'FRESH' : 'FRESH-OTHER-BRANCH';
  else if (!have) r.verdict = 'STALE';
  else {
    const isAnc = (a, b) => spawnSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: repo }).status === 0;
    if (isAnc(r.remoteHead, r.head)) r.verdict = 'AHEAD';
    else if (isAnc(r.head, r.remoteHead)) r.verdict = 'BEHIND';
    else r.verdict = 'DIVERGED';
  }
  if (r.flags.some((f) => f.startsWith('NOT-ON-')) && r.verdict === 'FRESH') r.verdict = 'FRESH-OTHER-BRANCH';
  // when the commit is current, clone-shape warnings no longer matter for freshness
  if (r.verdict === 'FRESH') r.flags = r.flags.filter((f) => f !== 'SINGLE-BRANCH' && !f.startsWith('REFSPEC-'));
  return r;
}

const FIX = {
  STALE: (r) => `remote ${r.audit} is at ${r.remoteHead.slice(0, 7)}, which this clone does not have. Run: git fetch origin +refs/heads/${r.audit}:refs/remotes/origin/${r.audit} && git checkout -B ${r.audit} origin/${r.audit}`,
  BEHIND: (r) => `local is behind remote ${r.audit}. Run: git fetch origin ${r.audit} && git merge --ff-only origin/${r.audit}`,
  DIVERGED: (r) => `local ${r.head.slice(0, 7)} and remote ${r.remoteHead.slice(0, 7)} have diverged. Ask the person which one is the code to audit.`,
  AHEAD: (r) => `local has commits the remote ${r.audit} does not. Fine for a fix branch; for an audit confirm with the person that unpushed work is in scope.`,
  'FRESH-OTHER-BRANCH': (r) => `HEAD equals remote ${r.audit} but you are on "${r.branch}". Check out ${r.audit} for the audit, or confirm the other branch is the one to audit.`,
};

{
  const repos = findRepos(root);
  const results = repos.map((r) => inspect(r, { offline: !!args.offline, branch: want }));
  if (args.json) { console.log(JSON.stringify(results, null, 2)); process.exit(results.some(bad) ? 2 : 0); }

  const lines = ['# Freshness check', `- checked: ${new Date().toISOString().slice(0, 10)}`, `- asked the remote with git ls-remote (not the local tracking refs)`, ''];
  lines.push('| repo | branch | local head | remote head | verdict | flags |', '|---|---|---|---|---|---|');
  for (const r of results) lines.push(`| ${r.name} | ${r.branch || '-'}${r.audit && r.audit !== r.branch ? ` (audit ${r.audit})` : ''} | ${(r.head || '-').slice(0, 7)} | ${(r.remoteHead || '-').slice(0, 7)} | **${r.verdict}** | ${r.flags.join(', ') || '-'} |`);
  lines.push('');
  const todo = [];
  for (const r of results) {
    if (FIX[r.verdict]) todo.push(`- ${r.name}: ${FIX[r.verdict](r)}`);
    for (const n of r.notes) todo.push(`- ${r.name}: ${n}`);
    if (r.flags.includes('SHALLOW')) todo.push(`- ${r.name}: shallow clone. History-based steps (blame, impact, delta since a commit) are limited. git fetch --unshallow if needed.`);
    if (r.flags.some((f) => f.startsWith('REFSPEC-DOES-NOT-COVER') || f === 'SINGLE-BRANCH')) todo.push(`- ${r.name}: single-branch clone: plain \`git fetch\` does not update ${r.audit}. Always use \`git fetch origin ${r.audit}\`, or \`git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'\`.`);
    if (r.flags.some((f) => f.startsWith('TRACKING-REF-STALE'))) todo.push(`- ${r.name}: the local origin/${r.audit} ref is out of date. Never trust it; this check used the remote itself.`);
    if (r.remoteBranches && r.defaultBranch && r.remoteBranches.length > 1) todo.push(`- ${r.name}: remote default branch is "${r.defaultBranch}"; other branches: ${r.remoteBranches.filter((b) => b !== r.defaultBranch).slice(0, 8).join(', ')}. Audit the default branch unless the person names another. Ask when unsure which is canonical.`);
    if (r.flags.some((f) => f.startsWith('DIRTY'))) todo.push(`- ${r.name}: uncommitted changes in the checkout; the audit covers them, so say so in the report or stash them.`);
  }
  if (todo.length) lines.push('## Do before auditing', ...todo, '');
  const bads = results.filter(bad);
  lines.push(bads.length ? `**NOT READY**: ${bads.map((r) => r.name).join(', ')} must be brought up to date before the audit (see above).` : '**READY**: every checked repo matches its remote head.');
  const out = lines.join('\n');
  console.log(out);
  if (args.mark) {
    const dir = ensureDir(path.join(root, '.audit'));
    const rec = {}; for (const r of results) if (r.head) rec[r.name] = { sha: r.head, branch: r.branch, remote: r.origin || '', date: new Date().toISOString().slice(0, 10) };
    fs.writeFileSync(path.join(dir, 'audited.json'), JSON.stringify(rec, null, 2) + '\n');
    console.log(`\nmarked as audited: ${Object.entries(rec).map(([n, v]) => `${n}@${v.sha.slice(0, 7)}`).join(', ')} (.audit/audited.json; delta.mjs diffs against it next time)`);
  }
  if (args.write) {
    const dir = ensureDir(path.join(root, '.audit'));
    fs.writeFileSync(path.join(dir, 'fresh.md'), out + '\n');
    console.log(`\nwritten: ${path.join(dir, 'fresh.md')}`);
  }
  process.exit(bads.length ? 2 : 0);
}

function bad(r) { return ['STALE', 'BEHIND', 'DIVERGED', 'NO-BRANCH', 'FRESH-OTHER-BRANCH'].includes(r.verdict); }
