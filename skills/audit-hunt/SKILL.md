---
name: audit-hunt
description: Hunt for bugs one coverage unit at a time using the audit map. Applies a bug-class checklist to each workflow slice, records candidates with evidence, then verifies each candidate with a cold second pass and a reproduction before calling it confirmed. Use as phase 4 of an audit, or when asked to systematically look for bugs in a defined area of code.
---

# Audit hunt (phase 4)

You hunt against the map from audit-map, one **unit** at a time, with a checklist, and every finding
must survive a second look. This is what separates a hunt from "I read some code and it looked odd".

Prerequisite: `.audit/` has `inventory.md`, `relations.md`, `workflows.md`, `invariants.md` and a
`ledger.md` with units. If not, run **audit-map** first.
`<skill>` = the folder containing this SKILL.md. Formats: `references/formats.md`.

## The loop (one unit per pass)

### 1. Pick the unit
Take the `uncovered` ledger row with the highest risk (money/limits and access first). Set it to
`hunting`. Write the unit name in `STATE.md` Next action so a crash does not lose your place.

### 2. Read it whole
Open every file of the unit and **read it fully**, not just matches. Open the workflow block(s) and
the invariants that name this unit. Open the REL blocks for every repo boundary it crosses. If the
unit is more than about 600 lines, split the ledger row and take one part.

### 3. Apply the checklist
Go through **every class** in `references/bug-classes.md`, in order. For each class answer its
questions for this unit. Skipping a class is allowed only if you write "n/a: reason" in your notes.
Quick profile: only the starred classes. Deep profile: all classes plus the stack hints in
`references/stack-hints.md`.

Then, for each invariant that mentions this unit, **walk each bypass-path** and ask: can this path
break the rule? Walk each workflow **failure-point**: what state is left behind?

### 4. Record candidates immediately
For each suspicion, add a block to `findings.md` with `status: candidate`, `class`, `where`,
`workflow`, `invariant` and a one-sentence `evidence`. Do not stop to fix it. Do not judge it yet.
Duplicate check: search `findings.md` for the same `where` or class before adding.

### 5. Verify every candidate (the second pass)
Do this for each candidate, ideally with a fresh subagent that has not seen your reasoning (give it
only the claim and the file paths). With no subagent, close your notes, re-read the lines from
scratch and try to **disprove** the claim. `references/verifier-prompt.md` is a ready prompt for that subagent.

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
`node <skill>/scripts/validate.mjs <root>`, update `STATE.md` (Next action: the next unit).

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
`references/bug-classes.md`. Tell it to write candidates to a separate file, not `findings.md`, and
merge them yourself (number the IDs, drop duplicates). Use a different subagent for verification.
