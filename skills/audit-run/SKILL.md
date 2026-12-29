---
name: audit-run
description: Start or resume a full bug hunt and audit across one or more repos. Use when asked to audit repos, hunt bugs, find what is broken across a system, or continue an earlier audit. Runs the phases in order (recon, relations, workflows, invariants, hunt, fix, report) and keeps all state in a .audit folder so any session or model can resume.
---

# Audit run (entry point)

This skill drives the whole bug hunt. It does little itself: it checks where the audit stands and
sends you to the right phase skill. All progress lives in plain files in `.audit/`, so you can stop
at any time and a new session (or a different model) continues from `STATE.md`.

Why this exists: bug hunting feels endless when each fix creates new bugs. That happens when fixes
are made without a map of what else touches the code and without a test that proves the bug is gone.
This audit builds the map first, then hunts against it, then fixes with a safety net.

## Paths and scripts

- `<skill>` means the folder that contains this SKILL.md. Scripts are in `<skill>/scripts/`.
- Run scripts with `node` (Node 18+) or `bun`. No install step. They work on Windows, macOS and Linux.
- `<root>` is the folder that contains the repos (or the repo itself when there is one).
- All audit files go in `<root>/.audit/`. Formats are in `<skill>/references/formats.md`.

## Step 1. Find out where you are

1. If `<root>/.audit/STATE.md` exists: read it, then read the last 20 lines of its Log. **Resume** (Step 3).
   If that audit is finished and `.audit/audited.json` exists, this is a **re-audit**: run `fresh.mjs <root> --write`,
   then `delta.mjs <root> --write`. Re-verify the findings/workflows it lists, map and hunt the code it calls
   unmapped, run `sweep.mjs`; do not start over.
2. If not: **start** a new audit (Step 2).

## Step 2. Start

Ask the person only what you cannot find out yourself. At most these four, in one message:

1. Which folder is the root, and which repos are in scope? (default: every git repo under the root)
2. Profile: `quick` (top workflows, highest-risk bug classes only), `standard` (default), `deep` (every
   unit, second-pass verification of every finding).
3. May I run the repos' tests, build and local servers? (Needed for the baseline and for reproductions.)
   Never touch production data or real credentials either way.
4. Report only, or fix too? Default **audit-only**: find, prove and report; change no code. Write
   `mode: audit-and-fix` and `fix-approved: all` (or the finding IDs) in `STATE.md` **only when the person
   says so**. The person may want to cross-check the findings first; `validate.mjs` rejects a fix without it.

If they cannot answer, pick the defaults, say so in one line, and go.

Then:

```
node <skill>/scripts/init.mjs <root> --profile standard
```

`init.mjs` also runs `fresh.mjs`, which asks each repo's REAL remote (`git ls-remote`) for its head and
compares it with what you have checked out. If it says **NOT READY**, update the checkout as it tells you
(never trust the local `origin/main`; single-branch clones never move it), re-run `fresh.mjs <root> --write`,
and audit only when it says READY. It fails closed: a repo that could not be checked (offline, no remote, not a git
repo) or is ahead of the remote is NOT READY too. `--allow-unverified` / `--allow-ahead` are explicit opt-outs that you
may use only when the person says so, and the report must name the repo. A nested repo deeper than the scan depth is
listed as NOT SCANNED (`--depth N` widens it). Audit the remote's default branch unless the person names another; if
several branches exist and it is unclear which is canonical, ask. Record the audited commits in your report.

Then run **audit-map** (phases 0 to 3). Do not skip it, even if you think you know the system.

## Step 3. Resume: pick the next phase

Read the Phases checklist in `STATE.md`. Take the first unchecked phase:

| Phase | Skill to load | Done when |
|---|---|---|
| 0 recon + baseline | audit-map | `inventory.md` exists and `baseline.md` has a row per repo |
| 1 relations | audit-map | every candidate in `relations.candidates.md` is in `relations.md` or dropped |
| 2 workflows | audit-map | the workflows that cover money, access, data writes and background jobs are traced |
| 3 invariants | audit-map | each workflow's protected data has invariants with all writers listed |
| 4 hunt | audit-hunt | every ledger unit is `covered` or `out-of-scope` |
| 5 fix | audit-fix | only if `fix-approved` allows it: each approved finding is `fixed`. In audit-only mode, skip to 6 |
| 6 report | this skill (Step 5) | `report.md` written, `validate.mjs` passes |

Phases 4 and 5 can alternate: hunt a slice, fix its confirmed findings, sweep, continue.
**Never fix during the hunt, and never hunt during a fix.** Fixing changes the thing you are mapping.

If the skill named above is not installed, read its SKILL.md from the same `skills/` folder directly.

## Step 4. Session rules (apply in every phase)

1. **Start** each session by reading `STATE.md`. **End** each session by updating `STATE.md`: tick
   phases, write the Next action as one concrete sentence (which file, which unit), add a Log line.
2. **Work one slice at a time.** Write results into the `.audit/` files as you go. Context is lost;
   files are not.
3. **Evidence or it did not happen.** Every claim carries `repo/path:line`. Quote the lines.
4. **Read-only by default.** Only the fix phase changes code. Never print or store secret values:
   env var names are fine, values are not. Replace any secret you see with `<REDACTED>`.
5. **Do not trust the first reading.** A finding needs a verdict from a second, cold pass
   (audit-hunt explains how). A subagent, if your tool has them, makes a better second pass than
   yourself. Without subagents, re-read the code from scratch and try to disprove it.
6. **Be honest about limits.** If something needs a running system, real data, or the person's
   decision, mark it `needs-validation`, not `confirmed`.
   Put the exact thing they must check in `needs-check`; the report turns these (and any `manual:` repros) into an "Only you can check" list.
7. Run `node <skill>/scripts/validate.mjs <root>` before ending a session. Fix every error it prints.

## Step 5. Report (phase 6)

```
node <skill>/scripts/sweep.mjs <root>      # first run: commands are listed as NEEDS APPROVAL; read them (--dry), then --approve
node <skill>/scripts/validate.mjs <root>   # also checks that every cited file:line exists
node <skill>/scripts/report.mjs <root>
node <skill>/scripts/fresh.mjs <root> --write --mark   # records the audited commits for the next re-audit
```

Write the findings to `.audit/findings.md` in this shape (one block per bug):

```
### FND-001 | Short title
- status: confirmed
- severity: high
- where: path/to/file.ts:140
- evidence: what you read or ran, with the exact lines
- repro: the command that shows it
```

Prose is not a report: `validate.mjs` must print zero errors before `report.mjs` runs. If the person
asked for `FINDINGS.md` at the root, copy `.audit/findings.md` there **after** validation; never write
only the root copy.

Open `.audit/report.md` and fill the two comment blocks: a five-line executive summary (state of the
system, the three most important findings, what to do first) and "What I could not verify".
Tell the person where the report is and give the summary in your reply. Do not paste the report.

## If something goes wrong

- Scripts print nothing useful: run them with `--help`, check the root path, check `node -v` (needs 18+).
- The repos are huge: tell `scan.mjs` the depth (`--depth 1`) and audit one repo at a time; keep the
  relations step for the pairs of repos that really talk to each other.
- You are a smaller model and the work feels too big: do exactly one unit per session. Small and
  finished beats broad and half-written.
