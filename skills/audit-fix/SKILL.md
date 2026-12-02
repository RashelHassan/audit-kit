---
name: audit-fix
description: Fix confirmed audit findings without creating new bugs. For each finding it builds a red reproduction first, measures the blast radius across all repos, makes the smallest change, re-checks every neighbour, runs a regression sweep of all earlier reproductions, and records the fix. Use as phase 5 of an audit, or whenever a fix keeps breaking something else.
---

# Audit fix (phase 5)

Fixes create new bugs when you change code without knowing who depends on it and without a test
that proves the bug is gone. This skill makes both impossible to skip.

Prerequisites: a `confirmed` finding in `.audit/findings.md` with a `repro`, and `.audit/relations.md`.
`<skill>` = the folder containing this SKILL.md. `<root>` = folder containing the repos.
Check first: `.audit/STATE.md` says `fix-approved:` for this finding (or `all`). If it says `none`, **stop**:
the person has not asked for fixes; report the finding instead. `node <skill>/scripts/fresh.mjs <root>` says READY (fixes go on the latest code of the branch the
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
node <skill>/scripts/impact.mjs <root> <file-you-will-change>
node <skill>/scripts/impact.mjs <root> <symbol, route, collection name or env var you will change>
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
5. `node <skill>/scripts/sweep.mjs <root>`: every earlier reproduction and invariant check. A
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
`node <skill>/scripts/validate.mjs <root>`. If the person's workflow allows commits, commit **one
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
