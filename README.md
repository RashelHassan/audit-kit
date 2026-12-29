# audit-kit

Reusable skills for two jobs, built to work in any coding-agent harness and any repo:

| Suite | Skills | For |
|---|---|---|
| **Bug hunt and audit** | `audit-run` (entry), `audit-map`, `audit-hunt`, `audit-fix` | Scan repos, map how they connect, trace workflows, write the rules that must hold, hunt bugs against that map, fix without breaking neighbours |
| **UI/UX audit** | `ui-audit`, `ui-fix` | Check palette, type, states, accessibility and real task flow; screenshot matrix; fix inside the product's own design system |

Why it works: the usual cycle "fix one bug, find three more" comes from fixing without a map of what
else touches the code and without a test that proves the fix. Here the map comes first, every finding
needs evidence and a second look, and every fix needs a red test, a blast-radius list, and a
regression sweep of all earlier reproductions.

## Install (60 seconds)

Needs Node 18+ (or Bun). No packages for the audit scripts.

```
node install.mjs                  # detects Claude Code, Codex, pi, OpenCode, Command Code in your home folder
node install.mjs --harness claude --scope project   # or into the current project only
node install.mjs --target <folder>                  # any other harness: its skills folder
node install.mjs --list | --dry | --uninstall | --only audit | --only ui | --link
```

| Harness | Skills folder used (global / project) |
|---|---|
| Claude Code | `~/.claude/skills` / `.claude/skills` |
| Codex, pi, Gemini CLI, Cursor, Copilot, Amp, Cline | `~/.agents/skills` / `.agents/skills` (universal) |
| OpenCode | `~/.config/opencode/skills` / `.agents/skills` |
| pi (own folder) | `~/.pi/agent/skills` / `.pi/skills` |
| Command Code | `~/.commandcode/skills` / `.commandcode/skills` |
| DeepSeek harness, DeepAI, anything else | `--target <its skills folder>`, or use the playbooks below |

Claude Code plugin: `.claude-plugin/` is included (plugin and marketplace manifest).

**No skills feature in your harness?** Use `PLAYBOOK-bughunt.md` and `PLAYBOOK-ui.md`: each is the
whole suite in one file. Tell the agent: "Read PLAYBOOK-bughunt.md in <kit folder> and follow it for
<your folder>". `AGENTS.snippet.md` has a ready paragraph for an `AGENTS.md`.

For UI screenshots only: `npm i -D playwright axe-core && npx playwright install chromium`.

## Use

Say it in plain words; the skill descriptions make the agent pick the right one.

- "Use the audit-run skill on `D:\projects` (repos: docrx, docrx-desk, omnipulse). Standard profile."
- "Continue the audit." (reads `.audit/STATE.md`; works in a new session or with another model)
- "Use ui-audit on the app at http://localhost:3000, repo `docrx`. Tour screens first."
- "Use ui-fix on UXF-003 and UXF-007."

Bug hunt flow: **audit-map** (scan, relations, workflows, invariants) then **audit-hunt**
(unit by unit, checklist, second-pass verification) then **audit-fix** (red test, blast radius,
smallest fix, neighbours, sweep) then report. State lives in `<root>/.audit/` as plain markdown.

## What is where

```
skills/        the six skills (SKILL.md + references + scripts), each self-contained
core/          single source for shared scripts and file formats (edit here)
tools/         plan.mjs (which files each skill ships), sync.mjs (copy core -> skills), check.mjs (validate the kit),
               build-playbook.mjs, selftest.mjs (end-to-end test of the scripts), score.mjs (score an audit against the seeded bugs),
               bench-report.mjs (aggregate runs per arm, gate a release)
bench/         seeded-bug fixture, answer key, probes and RESULTS.md; README explains the comparison
install.mjs    installer
package.json   npm scripts (test/sync/build) and the publish allowlist (bench/ is never packed)
PLAYBOOK-*.md  single-file versions for harnesses without skills
```

After editing `core/` or any `SKILL.md`: `node tools/sync.mjs && node tools/check.mjs && node tools/build-playbook.mjs && node tools/selftest.mjs`.
`npm test` runs the two gates that do not rewrite files (`check` and `selftest`).

## Scripts (all zero-dependency, cross-platform)

| Script | Does |
|---|---|
| `init.mjs` | Creates `.audit/` with valid templates |
| `scan.mjs` | Inventory per repo: stack, entry points, env var names, data stores, third parties, tests, hotspots |
| `relations.mjs` | Candidate links between repos: HTTP routes vs callers, shared data names, env vars, copied/drifted files, hosts |
| `impact.mjs` | Blast radius of a file/symbol/string across all repos, with a RE-CHECK LIST |
| `validate.mjs` | Enforces the `.audit/` formats (evidence, repro, blast radius, vocabulary); warns on manual-only high findings and on `needs-validation` without `needs-check` |
| `sweep.mjs` | Runs approved reproductions (scrubbed environment; unapproved ones are listed as NEEDS APPROVAL); flags REGRESSION and VIOLATED; lists `manual:` repros as MANUAL without running them |
| `report.mjs` | Builds the report skeleton |
| `ui-inventory.mjs` | Static UI scan: screens, tokens, palette report, type, shape, motion, i18n, a11y smells |
| `contrast.mjs` | WCAG contrast for pairs or a CSS token file |
| `shoot.mjs` | Screenshot matrix + gates (console, network, overflow, tap targets, focus, axe, vitals); a gate that did not run is NOT RUN, never PASS |

## Designed for weaker models too

Mechanical work is in scripts; steps are numbered with exact outputs; each skill is under 150 lines;
state is on disk so a small context window loses nothing; `validate.mjs` rejects findings without
evidence. If your model cannot see images, `ui-audit` has a no-vision mode and marks unseen
findings `not-seen`.

## Known limits

- Scripts are heuristics (text search, not a type checker). Their output is leads to verify.
- `shoot.mjs` needs Playwright and a running app; login flows need a saved storage state.
- Harness folder paths follow each tool's documented conventions; they were not all tested here.
  If a harness does not pick up the skills, use `--target` or the playbooks.

## Inspiration

Method ideas came from public skills and docs: coverage ledger and verify-before-report from
Cloudflare's security-audit skill; interaction-first UX auditing and hard gates from the jezweb UX
audit skill; root-cause-first debugging (systematic-debugging) and feedback-loop diagnosis; the
Agent Skills layout and harness portability notes (vercel-labs/skills, pi docs).

## License

MIT. See [LICENSE](LICENSE).
