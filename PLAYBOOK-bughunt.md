# Bug hunt and audit playbook

Single-file version for agents without a "skills" feature. Paste or point your agent at this file, then say what to audit.

**Where the scripts are:** wherever you unzipped audit-kit, in `core/scripts/` (below, `core/scripts/` means that folder; the bug-hunt scripts are in `core/scripts`, the UI scripts in `core/ui-scripts`; `validate.mjs` is in `core/scripts`). Run them with `node`. `<kit>` = the audit-kit folder. In the text, "load the X skill" means: read the section called X below.

Follow audit-run first; it tells you which later section to load.



---

# SECTION: audit-run


# Audit run (entry point)

This skill drives the whole bug hunt. It does little itself: it checks where the audit stands and
sends you to the right phase skill. All progress lives in plain files in `.audit/`, so you can stop
at any time and a new session (or a different model) continues from `STATE.md`.

Why this exists: bug hunting feels endless when each fix creates new bugs. That happens when fixes
are made without a map of what else touches the code and without a test that proves the bug is gone.
This audit builds the map first, then hunts against it, then fixes with a safety net.

## Paths and scripts

- `<skill>` means the folder that contains this SKILL.md. Scripts are in `core/scripts/`.
- Run scripts with `node` (Node 18+) or `bun`. No install step. They work on Windows, macOS and Linux.
- `<root>` is the folder that contains the repos (or the repo itself when there is one).
- All audit files go in `<root>/.audit/`. Formats are in the "formats" section of REFERENCE MATERIAL.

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
node core/scripts/init.mjs <root> --profile standard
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
7. Run `node core/scripts/validate.mjs <root>` before ending a session. Fix every error it prints.

## Step 5. Report (phase 6)

```
node core/scripts/sweep.mjs <root>      # first run: commands are listed as NEEDS APPROVAL; read them (--dry), then --approve
node core/scripts/validate.mjs <root>   # also checks that every cited file:line exists
node core/scripts/report.mjs <root>
node core/scripts/fresh.mjs <root> --write --mark   # records the audited commits for the next re-audit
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


---

# SECTION: audit-map


# Audit map (phases 0 to 3)

Hunting without a map finds shallow bugs and every fix breaks something you did not know was
connected. This skill produces four things: an inventory, verified relations between repos,
workflows traced to the code, and invariants (rules that must always hold) with every code path that
can break them.

Scripts are in `core/scripts/` (`<skill>` = the folder containing this SKILL.md). Run with
`node`. `<root>` is the folder containing the repos. Output goes to `<root>/.audit/`.
File formats: the "formats" section of REFERENCE MATERIAL. If `.audit/STATE.md` does not exist, create it first:
`node core/scripts/init.mjs <root>`.

## Phase 0. Recon and baseline

0. `node core/scripts/fresh.mjs <root> --write`. Must say READY (see audit-run). Never map a stale clone.
1. `node core/scripts/scan.mjs <root>` writes `inventory.md`. Read it fully.
2. For every repo, write one line in `STATE.md` (under Log) saying what the repo is **for** and who
   uses it. If you cannot tell, read its README and entry points until you can.
3. **Baseline.** If the person allowed running code: in each repo run the typecheck, the test suite and
   the build (commands are in the inventory's scripts line). Record in `baseline.md`: command,
   pass/fail counts, names of tests that already fail. Do not fix anything. Without a baseline, a
   failure after a fix cannot be attributed.
4. Note the **hotspots** from the inventory (biggest files, most-changed files, repos with no tests).
   They seed the ledger in Phase 3.
5. Tick phase 0 in `STATE.md`.

## Phase 1. Relations (how the repos connect)

1. `node core/scripts/relations.mjs <root>` writes `relations.candidates.md`. Every row is a lead.
2. For each row: open **both ends**. Keep it only if they really talk to each other. Write a `REL-###`
   block in `relations.md` (format in the "formats" section of REFERENCE MATERIAL) with the contract: request, response,
   errors, who owns the shape. Drop rows you cannot confirm.
3. Then look for what the script cannot see. Read the code for each item and add a REL block:
   - Shared database: which repo creates, reads, updates, deletes each collection/table? Where are
     the security rules or constraints, and which repo deploys them?
   - Auth: how does a token or session made in repo A get checked in repo B?
   - Copied code (`DUP` rows): which copy is the source of truth? Do the copies already differ?
   - Background links: cron jobs, queues, webhooks, realtime listeners, polling loops.
   - Deploy coupling: what must be deployed together or in order? What breaks if one is old?
   - External services: email, payments, AI providers, SMS; what happens when they fail or are slow.
4. List 3 to 5 **drift risks** at the top of `relations.md`: places where two repos hold their own
   copy of the same rule, shape or constant.
5. Tick phase 1.

## Phase 2. Workflows

A workflow is one journey through the system, traced to the code. See the "mapping-guide" section of REFERENCE MATERIAL
for how to choose and trace them.

1. Choose workflows (profile quick: 3 to 5; standard: 8 to 15; deep: all you can find). Always include
   everything that touches **money or limits, access control, data creation/deletion, and each
   background job**. Take candidates from the inventory's entry points, routes, screens and crons.
2. For each, write a `WF-##` block in `workflows.md`: actor, repos touched, data touched, then numbered
   steps, each with `repo path:line`, in the order they run. End with **failure-points**: where a
   network drop, double click, retry, offline period, slow service or crash between two steps would
   leave the data half-done.
3. Trace by reading the code, not by guessing from names. If you cannot follow a step, say so in the
   block ("unclear: ...") rather than inventing it.
4. Tick phase 2.

## Phase 3. Invariants and the ledger

An invariant is a rule that must always be true. Most serious bugs are an invariant with one more
way to break it than the author thought of.

1. From the workflows and data stores, write 10 to 30 `INV-###` blocks in `invariants.md`. Good
   examples are in the "mapping-guide" section of REFERENCE MATERIAL. Each has: the rule, **enforced-at** (file:line and
   layer: UI, server, database rules), **bypass-paths**, and **check** (a command, test, or probe).
2. **Bypass-paths is the important part.** For each invariant, find *every* code path that can write
   the protected data. Search for the collection/table name and list each writer: client code,
   server routes, admin tools, cron jobs, offline replay, imports, other repos, scripts. Each writer
   that does not go through the enforcement point is a candidate bug. Put the candidates in
   `findings.md` as `candidate` immediately (class from audit-hunt's list).
3. Build the **coverage ledger** (`ledger.md`): one row per unit = a workflow slice in one repo, plus
   the hotspots from Phase 0. Add the risk: money/limits and access control first. Mark all
   `uncovered`.
4. Run `node core/scripts/validate.mjs <root>`; fix errors. Tick phases 2 and 3 only when it passes.
5. In `STATE.md` write the Next action: "Phase 4: hunt unit X first" naming the riskiest unit.

## Quality bar

- A relation, workflow, or invariant with no `file:line` is not finished.
- Prefer fewer, correct entries to many guessed ones. A wrong map misleads every later phase.
- If the system is too big, map one repo pair or one product area end to end first, and say what you
  left out in `STATE.md`.


---

# SECTION: audit-hunt


# Audit hunt (phase 4)

You hunt against the map from audit-map, one **unit** at a time, with a checklist, and every finding
must survive a second look. This is what separates a hunt from "I read some code and it looked odd".

Prerequisite: `.audit/` has `inventory.md`, `relations.md`, `workflows.md`, `invariants.md` and a
`ledger.md` with units. If not, run **audit-map** first.
`<skill>` = the folder containing this SKILL.md. Formats: the "formats" section of REFERENCE MATERIAL.

## The loop (one unit per pass)

### 1. Pick the unit
Take the `uncovered` ledger row with the highest risk (money/limits and access first). Set it to
`hunting`. Write the unit name in `STATE.md` Next action so a crash does not lose your place.

### 2. Read it whole
Open every file of the unit and **read it fully**, not just matches. Open the workflow block(s) and
the invariants that name this unit. Open the REL blocks for every repo boundary it crosses. If the
unit is more than about 600 lines, split the ledger row and take one part.

### 3. Apply the checklist
Go through **every class** in the "bug-classes" section of REFERENCE MATERIAL, in order. For each class answer its
questions for this unit. Skipping a class is allowed only if you write "n/a: reason" in your notes.
Quick profile: only the starred classes. Deep profile: all classes plus the stack hints in
the "stack-hints" section of REFERENCE MATERIAL.

Then, for each invariant that mentions this unit, **walk each bypass-path** and ask: can this path
break the rule? Walk each workflow **failure-point**: what state is left behind?

### 4. Record candidates immediately
For each suspicion, add a block to `findings.md` with `status: candidate`, `class`, `where`,
`workflow`, `invariant` and a one-sentence `evidence`. Do not stop to fix it. Do not judge it yet.
Duplicate check: search `findings.md` for the same `where` or class before adding.

### 5. Verify every candidate (the second pass)
Do this for each candidate, ideally with a fresh subagent that has not seen your reasoning (give it
only the claim and the file paths). With no subagent, close your notes, re-read the lines from
scratch and try to **disprove** the claim. the "verifier-prompt" section of REFERENCE MATERIAL is a ready prompt for that subagent.

1. Restate the claim as one sentence: "An actor X can do Y, which causes Z."
2. Find the exact lines. Quote them in `evidence`.
3. Look for what would stop it: a guard earlier or later in the flow, a database rule or constraint,
   a server check, a config value, a test that covers it, a feature flag. Open those places.
4. Try to **reproduce** safely: a unit/integration test, a script against a local or test
   environment, with dummy data. Never use production data, real credentials, or real third-party
   side effects (emails, payments). Put the command in `repro` and a line in `repro.txt`
   (it must exit non-zero while the bug exists).
   If the logic can run without a live service, write a probe (`scripts/probe-mockdb.mjs` mocks the
   database). Use `repro: manual: <steps>` only when it truly needs a live service or console, and
   never for a `high`/`critical` finding you could probe: validate warns, and a manual repro cannot catch a regression.
5. Decide the verdict:
   - `confirmed`: you reproduced it, or the code path is unambiguous and nothing stops it. Set `severity` and `preconditions` (who can trigger it, what must already be true: "any signed-in doctor", "needs admin", "only on a legacy account"). A bug nobody can reach is not high.
   - `needs-validation`: depends on something outside the code (live config, database state, a
     deployed rule). Write in `verdict-note` exactly what must be checked and where.
     Also fill `needs-check`: the one fact only the owner can verify and where to look. The report lists these under "Only you can check".
   - `rejected`: something stops it, or it is intended behaviour. Write why in `verdict-note`.
     Keep rejected entries: they stop the same false alarm from being raised again.

### 6. Close the unit
A unit is `covered` only when all classes were applied and every candidate has a verdict. Otherwise
leave it `hunting` and say what is left in `notes`. Update `ledger.md`, run
`node core/scripts/validate.mjs <root>`, update `STATE.md` (Next action: the next unit).

When the ledger has no `uncovered` or `hunting` rows, tick phase 4 in `STATE.md`.

## What counts as a real finding (anti-false-positive rules)

Reject or downgrade:

- "Missing best practice" with no way for an actor to cause harm.
- Behaviour that depends on a deployment setting you cannot see: use `needs-validation`.
- An actor doing something to their **own** data that they are allowed to do.
- A crash only reachable with input no actor can send.
- A check missing in the UI when the server or database already enforces it. (The reverse, enforced
  only in the UI, is a real finding.)
- Style, naming, and refactoring wishes. Put them in `report.md` under "Tech debt", not in findings.

Severity (cap it at what you showed, not what you fear):

| Severity | Meaning |
|---|---|
| critical | Data loss, money/limit bypass at scale, account takeover, private data exposed to others |
| high | Wrong results users act on, bypass needing a valid account, silent data corruption, outage-level cost |
| medium | Wrong behaviour in an edge case, partial failure with recovery, noticeable cost or slowness |
| low | Cosmetic-functional, unlikely edge, poor message |
| info | Observation worth recording |

Ask yourself of every `confirmed` finding: does it **fully defeat** the intended rule, or only weaken it?

## Profiles

- **quick**: starred classes only; stop after the top units; skip the second pass for `low` and `info`.
- **standard**: all classes on every unit; second pass for every candidate that could be `medium` or higher.
- **deep**: all classes plus stack hints; second pass for everything; a second reader re-checks every
  `rejected` entry that touches money, access, or data loss.

## Parallel work (only if your tool has subagents)

Give each subagent one unit and only: the unit's files, its workflow and invariant blocks, and
the "bug-classes" section of REFERENCE MATERIAL. Tell it to write candidates to a separate file, not `findings.md`, and
merge them yourself (number the IDs, drop duplicates). Use a different subagent for verification.


---

# SECTION: audit-fix


# Audit fix (phase 5)

Fixes create new bugs when you change code without knowing who depends on it and without a test
that proves the bug is gone. This skill makes both impossible to skip.

Prerequisites: a `confirmed` finding in `.audit/findings.md` with a `repro`, and `.audit/relations.md`.
`<skill>` = the folder containing this SKILL.md. `<root>` = folder containing the repos.
Check first: `.audit/STATE.md` says `fix-approved:` for this finding (or `all`). If it says `none`, **stop**:
the person has not asked for fixes; report the finding instead. `node core/scripts/fresh.mjs <root>` says READY (fixes go on the latest code of the branch the
person names; fetch the remote first, never trust the local `origin/*`). `.audit/baseline.md` exists (known failing tests before any fix). If not, create it now
(run each repo's tests/typecheck/build once, record counts), before changing anything.

## One finding at a time

Take the most severe `confirmed` finding. Do **only** this finding. Do not refactor, rename, or
"clean up" nearby code.

### 1. Red first
You need one command that fails *because of this bug* and will pass when it is fixed: a failing test
at the lowest level that reaches the bug (best), or a short script against a local/test environment.
Run it **now**. Show that it fails and read the failure: is it failing for the reason in the finding?
If it fails for another reason, the reproduction is wrong: fix the reproduction, not the code.
Add the line to `.audit/repro.txt` (`ID | cwd | command`). Add the test to the repo's test suite.

No `node_modules` (no install allowed)? Write the reproduction as a probe in `.audit/probes/` that
imports the repo's own TypeScript and a fake database: `node --experimental-transform-types --import
./ts-register.mjs probe.mjs <repo>` (Node 22.7+; `init.mjs` puts `ts-register.mjs`, `ts-hooks.mjs` and
`probe-mockdb.mjs` there). Exit 1 while the bug exists, 0 when fixed. It runs the real function, so
it is stronger than reading the code. If the import chain needs a package, stub that one module in the probe.
Older Node: `bun probe.mjs <repo>` runs the same probe; see `stack-hints.md`.

If you cannot build a red reproduction, stop and say why in the finding (`needs-validation`). Do not
fix what you cannot show.

### 2. Blast radius
```
node core/scripts/impact.mjs <root> <file-you-will-change>
node core/scripts/impact.mjs <root> <symbol, route, collection name or env var you will change>
```
Read the **RE-CHECK LIST**. Then also check:
- `relations.md`: every REL block that mentions this code (other repos, copied files, contracts).
- `invariants.md`: every invariant whose `enforced-at` or `bypass-paths` mention this code.
- Copies: if the file exists in another repo (DUP rows), the same fix may be needed there.
Write the list in the finding's `blast-radius` field *before* editing: "will re-check: ...".
Text search cannot see dynamic use: treat "not found" as "unknown" and read around the edges.

### 3. Smallest fix
Change the least code that makes the red command green. Keep the public shape (function signatures,
return types, error codes, field names, response format) unless the finding is *about* that shape. If
you must change a shape, update every consumer from the blast radius in the same change.

### 4. Prove it, and prove nothing else moved
Run, in this order, and record each result:
1. The red command: now green.
2. Every test on the RE-CHECK LIST (tests that touch the changed code).
3. The full test suite, typecheck and build of **each repo you touched**. Compare with `baseline.md`:
   anything newly failing is yours.
4. For another repo on the RE-CHECK LIST that you did not touch: run its tests too.
5. `node core/scripts/sweep.mjs <root>`: every earlier reproduction and invariant check. A
   `REGRESSION` or `VIOLATED` means this fix broke an earlier fix or rule. Repro lines are shell commands: sweep runs
   only approved ones, with a scrubbed environment. Approve (`--approve`) only commands you wrote or read; a
   `.audit/` that arrived with someone else's repo is read by the person first.

### 5. Review your own diff (second-order checklist)
Read `git diff` as a stranger. For each changed line ask:
- New null/undefined/empty paths? New thrown errors that a caller does not catch?
- Changed return value, status code, error text, field name or default that a caller relies on?
- Changed data shape that another repo or old stored data (already in the database/local storage) cannot read?
- New write: atomic? repeated on retry? allowed by the security rules/permissions? limited in count and cost?
- Offline replay, double click, two tabs: still safe?
- A test I removed or loosened to make this pass? (Not allowed without saying so.)
- Did I touch more files than the finding needs?

### 6. Record
Update the finding: `status: fixed`, `fix` (commit or one line), `regression-test` (path::name),
`blast-radius` (what you re-checked and the result). Add a `FIX-###` block to `fixlog.md`. Run
`node core/scripts/validate.mjs <root>`. If the person's workflow allows commits, commit **one
finding per commit** with the finding ID in the message so a bad fix can be reverted alone. Do not
push unless the person said to.

## Stop rules (these are what end the endless cycle)

- **Do not fix a fix.** If your fix makes a test fail that passed before, **revert it first**
  (`git revert` or restore the file), then understand why. Patching forward on top of a broken fix
  stacks guesses.
- **Two-strike rule.** If two attempts on the same finding each broke something else, stop. Your map
  of that area is wrong. Go back to audit-map: re-trace the workflow, update `relations.md`
  and `invariants.md`, then try again.
- **Batch check.** After every 3 fixes, and at the end of the session, run the full sweep and the
  full suites of all touched repos. Red means the last fix is the suspect: bisect over the fixlog.
- **Needs a decision?** Changing a contract that other repos or stored data depend on, removing a
  feature, or a fix that costs money: describe the options and ask the person before editing.
- **Fix cannot be safe in code alone** (a rule must be deployed, a migration must run, data must be
  repaired): write the exact steps for the person in the finding; mark `fixed` only after they confirm.

## Finish

When no `confirmed` findings are open, tick phase 5 in `STATE.md`. Next action: phase 6 (report).
Run the sweep and `validate.mjs` once more.


---

# REFERENCE MATERIAL


## FORMATS.md

# .audit/ file formats (single source of truth)

All audit state lives in a folder named `.audit/` at the **workspace root**: the folder that
contains the repos being audited (or the repo itself when there is only one). Plain markdown,
so any model, any harness, and any human can read and edit it. `validate.mjs` checks the rules
below.

## Files

| File | Written by | Purpose |
|---|---|---|
| `STATE.md` | every skill | Where the audit is, what to do next. Read FIRST in every session. |
| `inventory.md` / `inventory.json` | `scan.mjs` | Per-repo facts (generated, do not hand-edit). |
| `relations.candidates.md` | `relations.mjs` | Machine-found links between repos (unverified). |
| `relations.md` | agent | Verified links between repos: the contract map. |
| `workflows.md` | agent | User/system journeys traced through the code. |
| `invariants.md` | agent | Rules that must always hold, and where they are enforced. |
| `ledger.md` | agent | Coverage ledger: what has and has not been hunted. |
| `findings.md` | agent | Every candidate/confirmed/rejected bug. |
| `repro.txt` | agent | One runnable command per finding (regression sweep reads it). |
| `fixlog.md` | agent | One entry per fix: files, neighbours re-checked, tests run. |
| `report.md` | agent | Final report. |
| `ui/` | UI skills | UI audit state (see the ui-audit skill). |

## STATE.md

```
# Audit state
- root: .
- started: 2026-11-30
- profile: standard          # quick | standard | deep
- mode: audit-only            # audit-only | audit-and-fix
- fix-approved: none          # none | all | FND-001, FND-004
- repos: repoA, repoB

## Phases
- [x] 0a freshness (fresh.mjs READY; commits in fresh.md)
- [x] 0 recon
- [ ] 1 relations verified
- [ ] 2 workflows mapped
- [ ] 3 invariants written
- [ ] 4 hunt
- [ ] 5 fix
- [ ] 6 report

## Next action
One concrete sentence: what the next session must do, and which file/slice to start with.

## Log
- 2026-11-30: scanned 4 repos; 11 relation candidates.
```

## relations.md

One block per verified link:

```
### REL-001 | repoA -> repoB | http
- what: POST /api/quota/consume
- provider: repoB path/to/handler.ts:120
- consumer: repoA path/to/client.ts:44
- contract: request {id, units}; response {balance}; errors 402 exhausted
- drift-risk: types copied by hand in both repos
```

`kind` is one of: `pkg`, `http`, `data`, `env`, `dup`, `host`, `event`, `other`.

## workflows.md

```
### WF-01 | Doctor finalises a prescription
- actor: doctor (browser)
- touches: repoA, repoB
- data: prescriptions, quota ledger
1. repoA src/ui/Pad.tsx:210  click Save
2. repoA src/services/rx.ts:88  POST /api/quota/consume   (REL-001)
3. repoB api/quota.ts:140  transaction: write ledger + marker
4. repoA src/services/rx.ts:102  write prescription to the database
- failure-points: network drop between 2 and 4; double click; offline
```

## invariants.md

```
### INV-001 | A prescription exists only if one quota unit was consumed for it
- enforced-at: firestore.rules:84 (rules); api/quota.ts:140 (server)
- bypass-paths: direct client write; offline outbox replay; admin script
- check: .audit/repro.txt entry INV-001   (or a test path)
```

## ledger.md

A markdown table. One row per *coverage unit* (a workflow slice in one repo, or a risky area).

```
| unit | repo | workflow | status | notes |
|---|---|---|---|---|
| quota consume API | repoB | WF-01 | covered | FND-003, FND-004 |
| offline outbox replay | repoA | WF-01 | uncovered | |
```

`status` is one of: `uncovered`, `hunting`, `covered`, `out-of-scope`.
`covered` means every bug class in the hunt checklist was applied to the unit and every
candidate got a verdict. A unit with candidates still open is `hunting`.

## findings.md

```
### FND-001 | Short title
- status: candidate        # candidate | confirmed | needs-validation | rejected | fixed | wontfix
- severity: high           # critical | high | medium | low | info   (required once confirmed)
- repo: repoB
- class: quota             # one bug class from the hunt checklist
- where: api/quota.ts:140     # path:line of the code; validate.mjs checks the file and line exist (an error once confirmed)
- preconditions: who can trigger it and what must already be true (e.g. any signed-in doctor; needs 2 of 5 milestones done)
- workflow: WF-01
- invariant: INV-001
- evidence: what you read or ran, with file:line. Quote the exact lines.
- repro: the exact command that shows it (also add a line to repro.txt). Write `manual: <steps>` only when it needs a live
         service, a console or a person; see "repro.txt" below.
- needs-check: the one fact only the owner can verify and where to look (a console setting, the deployed index list, a proxy
         header, a product decision). Optional on any finding, expected on every `needs-validation` one.
- root-cause: one or two sentences
- fix: commit sha or one-line description
- regression-test: path/to/test::test name
- blast-radius: the consumers/neighbours you re-checked and the result
- verdict-note: why rejected / why needs-validation
```

Rules `validate.mjs` enforces:

- IDs are unique (`FND-###`, `INV-###`, `WF-##`, `REL-###`).
- `confirmed` needs `severity`, `where`, `evidence`, `repro`. A confirmed `critical`/`high` finding without
  `preconditions` gets a warning: severity is only honest when it says who can actually exploit it.
- Nothing may be `fixed` (or logged in fixlog.md) while STATE.md says `fix-approved: none`, or lists other IDs.
  Audit-only is the default; the person must say yes to fixes.
- `fixed` needs `fix`, `regression-test`, `blast-radius`.
- A `confirmed` or `fixed` finding needs a repro line: an executable command, or `manual: <steps>`. A `critical`/`high`
  finding whose repro is manual only gets a warning, and the summary prints how many confirmed findings have an executable repro and how many are manual-only. For a logic bug, write a
  probe (`scripts/probe-mockdb.mjs` is a mock Firestore-style db) instead of a manual repro; use `manual:` only when it truly needs a live service.
- `rejected` and `needs-validation` need `verdict-note`. `needs-validation` also gets a warning without `needs-check`.
- A ledger row marked `covered` must not reference a finding still `candidate`.

Write findings to `.audit/findings.md`. A `FINDINGS.md` at the root is a deliverable copy, not the audit
state: copy it there only after `validate.mjs` passes, and never write only the root copy.

## repro.txt

One line per finding or invariant, `ID | working directory relative to root | command`.
Convention: **the command exits non-zero while the bug exists and zero once it is fixed.**

```
FND-001 | repoB | bun test tests/quota.test.ts -t "double consume"
INV-001 | repoB | node .audit/probes/inv-001.mjs
```

`sweep.mjs` runs every line. A fixed finding whose command fails again is a REGRESSION.

A repro line is a shell command, so it is treated as untrusted: sweep runs it only after approval (`--approve`,
recorded per command in `repro.approved.json`; a changed command needs approval again), with a scrubbed environment
(PATH, HOME, locale, `AUDIT_*` and names given with `--env`; `--inherit-env` passes everything). A command that
arrived with a repo you did not write must be read by the person before `--approve`. validate.mjs also checks that
a probe file named in a command exists.

A line whose command starts with `manual:` is never run. It is listed as `MANUAL` (not a failure) with its steps, and the
report puts it under "Only you can check":

```
FND-014 | repoA | manual: sign up with a new email while the project's sign-up setting is off; expect it to be refused
```

A finding whose own `repro:` field starts with `manual:` counts as its manual repro, so the steps are written once.
A manual repro cannot catch a regression, so prefer a probe whenever the logic can run without the live service.

## fixlog.md

```
### FIX-001 | FND-001 | 2026-11-30
- files: api/quota.ts, tests/quota.test.ts
- change: one line
- callers re-checked: output of impact.mjs, with the result for each neighbour
- tests run: command and result (before: red, after: green, neighbours: green)
- sweep: PASS (all repro lines) / list of failures
```


## mapping-guide.md

# Mapping guide

## Choosing workflows

Start from where the system is entered, and rank by what happens if it goes wrong.

| Source | How to find it | Example workflow |
|---|---|---|
| Screens / routes | inventory entry points, router files, menu components | "User finalises and prints a record" |
| API routes | `relations.candidates.md` HTTP table, route files | "Client asks the server to consume a unit of allowance" |
| Background jobs | crons, intervals, queue consumers, webhooks | "Nightly job disables expired accounts" |
| Money and limits | grep: price, quota, credit, balance, payment, limit, plan | "User buys a package and the balance changes" |
| Access | grep: auth, token, role, claim, permission, owner | "Invited user sets a password and gets access" |
| Data lifecycle | create / update / delete / import / export / restore | "Record is edited after it was finalised" |
| Offline / sync | outbox, queue, retry, service worker, cache | "Work done offline is uploaded later" |

Rank each: **impact** (money, health/safety, privacy, data loss, reputation) times **how many users**.
Trace the high ones first.

## Tracing a workflow

1. Find the trigger (click handler, route, cron entry). Write `repo path:line`.
2. Follow the call one hop at a time. At every hop write the next `path:line`. Cross a repo boundary
   only through a verified REL.
3. Note at each hop: what is **read**, what is **written**, what is **checked** (auth, validation,
   limits), what happens on **failure**.
4. Stop at the last durable write. Then ask the failure questions below.

### Failure questions (fill `failure-points`)

- What if the network drops between step N and step N+1? Is the first write undone, repeated, or left?
- What if the user double-clicks, or two tabs/devices do it at once?
- What if the same request is sent twice (client retry, server retry, replay)? Is it idempotent?
- What if the user is offline here? Where does the work wait, and what replays it?
- What if the downstream service is slow, down, or returns an error body with status 200?
- What if the input is empty, huge, in another script (Bengali digits, Arabic), or has odd whitespace?
- What if the clock is wrong, or a day boundary passes mid-flow?
- What if the actor has an older version of the client?

## Writing invariants

First, diff every list in config against what the server enforces (steps, roles, required fields,
limits). Each missing item is already an invariant with a known bypass path. Also list every folder
that copies another repo's code (`vendor`, `*_api`, `copy`): decide with grep whether it is imported,
tested or deployed. If nothing references it, record it as a dead copy (it misleads greps and fixes).

Pattern: "**Whenever X, Y is always true**", testable by a command or probe.

Examples (generic):

- A record that counts against a limit exists only if the limit was decremented once for it.
- A balance never goes below zero, and never changes without a ledger entry.
- A user can read and write only their own records (and staff only within their scope).
- One person has at most one account (by each unique key: id number, email, phone).
- A finalised/issued document cannot change; a correction creates a new one.
- Every write that needs a server check is impossible to do without it (also directly against the database).
- A job that can be run twice has the same result as running it once.
- Data shown on screen equals data stored (no stale or optimistic value left after a failure).
- Secrets never appear in the client bundle, logs, or error messages.
- Every environment variable the code needs has a documented value and a safe behaviour when missing.

### Finding bypass-paths

For each invariant, search for every writer of the protected data:

```
grep -rn "<collection or table name>" <root> --include=*.ts --include=*.tsx --include=*.js --include=*.py --include=*.rules
```

(or `rg`). List each hit that **writes** (set, add, update, delete, insert, batch, transaction, REST
PATCH/POST to the database). For each: does it pass through the enforcement point? Direct client
writes to a database that has only security rules, admin scripts, imports, other repos, offline
replay and cron jobs are the usual bypasses. Rules cannot count documents or call servers: anything
that needs a count or an external check cannot be enforced by rules alone.

### Check column

Give a command that fails when the invariant is broken, even a crude one: a unit test, a script that
reads the database and counts, a `grep` that must return nothing. If none is possible yet, write
"manual: <steps>" and add `needs-validation` thinking to the finding.

## Ledger units

One row per place a bug could live and be covered in a single sitting (about 1 to 3 files, or one
workflow slice in one repo). Too big to cover in one session? Split it. Good units: "quota consume
API (server)", "offline outbox replay (client)", "registration duplicate checks (server)".
Rank risk: money/limits and access first, data loss second, everything else after.


## bug-classes.md

# Bug classes

Apply every class to the unit. Starred (*) classes are the quick profile. "Look for" lines are
search starters, not proof. Use `grep` or `rg`.

## 1. Authorization and ownership *
- Who may call this? Is that checked on the **server/database**, not only in the UI?
- Can a user pass another user's id and get or change their data (IDOR)?
- Does every alternate path (admin route, import, batch, offline replay, other repo) check the same thing?
- Look for: handlers that read an id from the request body or URL and use it without comparing to the caller; database rules with `allow ... if true` or only `isSignedIn()`.
- **Client-only gate**: a rule the UI enforces (steps done, forced password change, "tour finished", plan limits) but the endpoint behind it never checks. Call the endpoint directly in your head: what stops it?
- **List diff**: when a config/array lists N requirements (milestones, roles, required fields), find the server code that enforces them and compare the two lists item by item. A missing item is a bug candidate (found 3 of 5 missing in a real trial).
- **Comment or name says verified, code does not**: functions named `verify*`, `check*`, `recompute*` or docs saying "on the server" must be read line by line; a lookup that only proves the user exists is a stub. Prove it by running the function with a fake that should fail.

## 2. Money, quota and limits *
- Is every limit enforced where it cannot be bypassed (server, or a rule that needs a server-written marker)?
- Is each decrement/charge **idempotent** (same request twice changes the balance once)?
- Can the balance go negative, or a refund exceed the charge? Is there a ledger entry for every change?
- What if the charge succeeds and the thing it paid for fails, or the reverse?
- Look for: `balance`, `quota`, `credit`, `price`, `amount`, `units`, `decrement`, `increment`, read-then-write without a transaction.

## 3. Data integrity *
- Is a multi-step write atomic (transaction/batch), or can it stop halfway?
- Uniqueness: enforced by the database/key, or only by "check then insert" (race)?
- Can records be orphaned (parent deleted, child kept) or duplicated (retry creates twice)?
- Are ids generated safely (collisions, predictable, user-controlled)?
- Look for: two sequential writes with an `await` between them; `exists()` followed by `set()`.

## 4. Concurrency and races *
- Two tabs, two devices, a double click, a retry: what happens to read-modify-write code?
- Is there a lock, version number, or transaction? Are listeners/timers cleaned up on unmount?
- Look for: `get()` then `set()` on the same key; module-level mutable state in a server; `setInterval` without clear.

## 5. Offline, sync and caching *
- What is queued while offline, in what order, and what replays it? Is replay idempotent?
- Conflict: two devices edit the same record. Who wins? Is anything silently lost?
- Can a replayed action now violate a rule that changed meanwhile (limit used up, account disabled)?
- Stale cache: is a cached value used after it should have expired or been invalidated?
- Look for: `outbox`, `queue`, `sync`, `IndexedDB`, `localStorage`, `service worker`, `cache`, `lastModified`, timestamps used for ordering.

## 6. Error handling and failure paths *
- Are errors swallowed (`catch {}`), logged and ignored, or turned into success?
- Is a non-2xx response, a timeout, or an error body with status 200 handled?
- Do retries have a limit and backoff? Can a failure loop forever or hammer a service?
- Does the user see a false success, or a stuck spinner, after a failure?
- Look for: empty `catch`, `.catch(() => {})`, `fetch` without checking `res.ok`, `await` missing on a promise.

## 7. Input validation and parsing
- Phone, email, id numbers: normalised before comparing (spaces, hyphens, `+88`, case, Unicode digits like Bengali ০-৯)?
- Numbers: decimals, rounding, negative, NaN, huge values, units (minutes vs seconds, paisa vs taka)?
- Strings: empty, whitespace-only, very long, special characters, other scripts, emoji.
- Is validation on the server too? Same rules in both places (copy drift)?
- Look for: `parseInt` without radix or NaN check, `Number(x)` on user text, regex on names or numbers.

## 8. Time and dates
- Time zone: stored in UTC, displayed local? "Today" computed in which zone? Day boundaries, month ends, DST?
- Expiry/validity maths: off-by-one day, inclusive vs exclusive, months with different lengths.
- Client clock vs server clock: which one decides?
- Look for: `new Date()`, `Date.now()`, `getDate`, `toISOString().slice(0,10)`, `setMonth`, hard-coded offsets.

## 9. State machines and ordering
- What are the states (draft, final, cancelled, expired...)? Which transitions are legal? Are illegal ones blocked on the server?
- Can a step be skipped, repeated, or run out of order by calling the API directly?
- Look for: `status`/`state` fields assigned in several places; booleans that can disagree (`isDone` and `status`).
- A transition handler (`activate`, `approve`, `claim`) that never reads the current state: it works from any state, so earlier steps can be skipped.
- Expiry or cleanup jobs that select one state only: moving the record to another state silently escapes them.

## 10. Cross-repo contract drift *
- Do two repos hold their own copy of the same type, constant, rule, or code? Do the copies differ?
- Does a change in the provider's response or error codes break the consumer?
- Are env var names, collection names, route paths and enum values identical on both ends?
- Look for: `DUP` and `DUP-DRIFT` rows in `relations.candidates.md`; hand-copied interfaces; string literals for the same concept in two repos.

## 11. Configuration, secrets and environments
- Hard-coded values that should be config (limits, prices, URLs, model names)? Config read at the wrong time?
- Unsafe defaults when a variable is missing (fail open)? Differences between dev, test and production?
- Secrets in the repo, the client bundle, logs, error messages, or screenshots?
- Look for: `process.env.`/`import.meta.env.` with a fallback string, `VITE_`/`NEXT_PUBLIC_` names holding secrets, `.env` files committed, `console.log(` of objects with tokens.

## 12. Cost and performance *
- Unbounded reads/writes: loops over all documents, polling, listeners that re-read everything, N+1 queries, missing `limit`/pagination?
- Is there a cap per user/day on anything a user (or script) can create or trigger?
- Can a valid user, by script, run up a bill (writes, AI calls, emails, storage)?
- Platform limits: request count, subrequests per call, CPU time, document size, batch size.
- Look for: `onSnapshot`/listeners on large collections, `setInterval` with network calls, `getDocs` without `limit`, `Promise.all` over unbounded lists.

## 13. Security surface
- Injection (SQL/NoSQL/command), XSS (`dangerouslySetInnerHTML`, `innerHTML`), SSRF (fetching a user URL), open redirects, CORS `*` with credentials, missing CSRF protection.
- Rate limiting on login, registration, password reset, expensive endpoints?
- Do error messages reveal internals or whether an account exists?
- Look for: string-built queries, `eval`, `new Function`, `fetch(userInput)`, `Access-Control-Allow-Origin`.

## 14. Privacy and sensitive data
- Where is personal/sensitive data stored, logged, cached, sent to third parties (analytics, AI providers, email)?
- Is it minimised, access-controlled, and deletable? Does an export or backup leak it?
- Look for: logs of request bodies, third-party SDK calls with user objects, data in URLs.

## 15. Observability and recovery
- If this fails in production, will anyone know (logs, alerts)? Can an operator tell which request failed and why?
- Are migrations/backfills re-runnable? Is there a way back (rollback, backup, soft delete)?

## 16. Tests and build
- Do the tests for this unit actually fail when the code is wrong (assertions present, no over-mocking of the thing under test)?
- Skipped/`only` tests, snapshot tests that approve anything, flaky timing, tests that depend on the date.
- Does CI run them? Is there a gap between what the tests cover and the invariants?

## 17. Dependencies and platform
- Deprecated or unpinned dependencies, known-vulnerable versions, duplicated libraries, APIs removed in the next major version.
- Runtime differences (Node versions, browser support, edge runtime lacks a Node API).

## 18. UI shows the truth
- Is the screen's value derived from stored data, or from a local copy that can go stale?
- Optimistic updates: rolled back on failure? Loading, empty and error states present and correct?
- Counters, totals and badges: computed the same way everywhere (UI vs server vs report)?


## stack-hints.md

# Stack hints (deep profile, and whenever the inventory shows the stack)

Short, concrete things that bite in common stacks. Verify against the code; do not assume.

## TypeScript repos with no install
- Plain Node 22.7+ can run the repo's `.ts` with `--experimental-transform-types` plus the resolver
  in `.audit/probes/ts-register.mjs` (extensionless imports). Fails on tsconfig path aliases, JSX and
  npm packages: stub those. Use it for repro probes and to check what a function really returns.
- Older Node? `bun probe.mjs <repo>` runs `.ts` natively (same probe), or `npx tsx probe.mjs <repo>` when tsx
  is installed. Neither: build the probe from a copy of the function (say so in the finding).

## Firebase / Firestore
- Security rules cannot count documents, cannot call servers, and cannot enforce rate limits. Anything
  that needs those must go through a server that writes a marker the rule checks (`exists()`), or be
  capped differently. Every collection written directly from the client needs a "what stops a script
  with a valid login from creating a million of these" answer.
- `allow update` with no field checks lets the owner change any field (status, counters, ownership).
- Counter documents: client-raised counters need server or rule limits; "greater than before" is not a limit.
- Rules in the repo may differ from rules deployed. Mark as `needs-validation` what depends on deployment.
- Realtime listeners (`onSnapshot`) bill a read per changed document per listener; check listener scope,
  restarts and metadata-only changes. Offline persistence can replay writes late.
- Reads in security rules (`get`, `exists`) are billed too. Collection group queries need indexes and rules.
- Admin SDK or REST calls with a service account bypass rules completely: check what they accept from users.

## Cloudflare Workers / edge runtimes
- Limits: subrequests per invocation, CPU time, request body size, no Node-only APIs unless a compat flag is set.
- Rate-limit bindings only see requests that pass through the Worker, not direct database calls.
- Module-level state is shared between requests on the same isolate and lost on restart: not a database.
- Cron triggers run without a user: check they are idempotent and bounded.
- `waitUntil` work may be dropped; do not rely on it for must-happen writes.

## Serverless / REST APIs (any)
- Is auth verified on every route, including new and "internal" ones? Is the token's audience/issuer checked?
- Is the response status truthful (no 200 with an error body)? Are 4xx and 5xx handled by clients?
- Are request bodies validated and size-limited? Are webhooks signature-checked and replay-safe?

## React / PWA clients
- State derived in effects with missing dependencies, effects that fetch without cleanup (race: old
  response overwrites new), event listeners and timers not removed.
- Service worker caching old bundles after a deploy; stale API shape vs new server.
- Secrets in `VITE_*`/`NEXT_PUBLIC_*` variables ship to every user.
- `localStorage` used for anything that must be trusted (limits, roles, "tour finished", "bonus claimed").
  A user can edit it. Server must be the authority.
- Forms: double submit, disabled state while pending, errors shown near the field, input preserved on error.

## SQL databases
- Constraints (UNIQUE, FK, CHECK) as the real enforcement; "check then insert" races; transactions and
  isolation level; N+1 queries; missing indexes on filter columns; migrations that lock big tables.

## Payments, email, SMS, AI providers
- Idempotency keys on charges. Webhook arrives twice or out of order. Provider down: queue and retry
  with a limit, never lose or double-send. Cost per call vs per-user caps. Prompts built from user text
  (prompt injection, data leaking into the provider). Failure of the provider must not consume the
  user's allowance.

## Mobile / desktop apps
- Background/foreground transitions, permission denial, offline start, app update with old local data
  (migrations), deep links, clipboard and file access.
