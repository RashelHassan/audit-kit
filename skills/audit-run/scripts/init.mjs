#!/usr/bin/env node
// init.mjs - create the .audit/ folder with empty, valid templates (safe to re-run: never overwrites).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, findRepos, ensureDir } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) { console.log('Usage: node init.mjs <root> [--profile quick|standard|deep] [--offline]\nCreates <root>/.audit with STATE.md, findings.md, invariants.md, workflows.md, relations.md, ledger.md, repro.txt, fixlog.md (existing files are kept).'); process.exit(args.help ? 0 : 1); }
const root = path.resolve(args._[0]);
const dir = path.join(root, '.audit');
const profile = ['quick', 'standard', 'deep'].includes(args.profile) ? args.profile : 'standard';
const repos = findRepos(root).map((r) => path.basename(r)).join(', ');
const today = new Date().toISOString().slice(0, 10);
ensureDir(path.join(dir, 'probes'));
// helpers for running a repo's TypeScript in a probe without installing anything (see audit-fix, step 1)
const here = path.dirname(fileURLToPath(import.meta.url));
const helperMisses = [];
for (const f of ['ts-hooks.mjs', 'ts-register.mjs', 'probe-mockdb.mjs']) {
  const to = path.join(dir, 'probes', f);
  if (fs.existsSync(to)) continue;
  try { fs.copyFileSync(path.join(here, f), to); } catch { helperMisses.push(f); }
}
const files = {
  'STATE.md': `# Audit state\n- root: .\n- started: ${today}\n- profile: ${profile}          # quick | standard | deep\n- mode: audit-only            # audit-only | audit-and-fix  (audit-only: report, change no code)\n- fix-approved: none          # none | all | FND-001, FND-004  (who said yes: the person, on what date)\n- repos: ${repos}\n\n## Phases\n- [ ] 0a freshness (fresh.mjs says READY; audited commits recorded in fresh.md)\n- [ ] 0 recon (scan.mjs run, baseline of tests/build recorded in baseline.md)\n- [ ] 1 relations verified\n- [ ] 2 workflows mapped\n- [ ] 3 invariants written\n- [ ] 4 hunt\n- [ ] 5 fix\n- [ ] 6 report\n\n## Next action\nRun phase 0: scan the repos and record the test/build baseline.\n\n## Log\n- ${today}: audit created.\n`,
  'baseline.md': '# Baseline (before any fix)\n\nOne line per repo: the command, and how many tests/checks pass or fail BEFORE the audit changes anything.\nThis is how a later failure is attributed to a fix instead of being blamed on history.\n\n| repo | command | result (pass/fail counts) | known failing tests |\n|---|---|---|---|\n',
  'findings.md': '# Findings\n\n<!-- Block format: see FORMATS.md. Start with "### FND-001 | title". -->\n',
  'invariants.md': '# Invariants (rules that must always hold)\n\n<!-- ### INV-001 | statement  /  - enforced-at:  /  - bypass-paths:  /  - check: -->\n',
  'workflows.md': '# Workflows\n\n<!-- ### WF-01 | name  /  - actor:  /  - touches:  /  - data:  /  numbered steps with file:line  /  - failure-points: -->\n',
  'relations.md': '# Verified relations between repos\n\n<!-- ### REL-001 | repoA -> repoB | http  /  - what:  /  - provider:  /  - consumer:  /  - contract:  /  - drift-risk: -->\n',
  'ledger.md': '# Coverage ledger\n\n| unit | repo | workflow | status | notes |\n|---|---|---|---|---|\n',
  'repro.txt': '# ID | cwd (relative to root) | command   (exit non-zero while the bug exists, zero when fixed)\n',
  'fixlog.md': '# Fix log\n',
};
for (const [name, text] of Object.entries(files)) {
  const p = path.join(dir, name);
  if (fs.existsSync(p)) { console.log(`kept     ${name}`); continue; }
  fs.writeFileSync(p, text); console.log(`created  ${name}`);
}
if (helperMisses.length) console.log(`\n!! could not copy probe helpers into .audit/probes: ${helperMisses.join(', ')}. Probes that need them will fail; copy them from the skill's scripts/ folder by hand.`);
// Freshness preflight: is each checkout the real, latest code? (non-fatal here; the audit must not start on NOT READY)
const fresh = path.join(here, 'fresh.mjs');
if (!args.offline) {
  if (!fs.existsSync(fresh)) console.log('\n!! fresh.mjs is not next to init.mjs, so freshness was NOT checked. Run init.mjs from the skill folder, then run fresh.mjs before auditing.');
  else {
    const r = spawnSync(process.execPath, [fresh, root, '--write'], { encoding: 'utf8' });
    console.log('\n' + (r.stdout || r.stderr || '').trim());
    if (r.status === 2) console.log('\n!! Bring the repos up to date (steps above) and re-run fresh.mjs before auditing. An audit of old code reports bugs that are already fixed.');
  }
}
console.log(`\n.audit ready at ${dir}\nNext: node scan.mjs ${root}`);
