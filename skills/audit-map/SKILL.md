---
name: audit-map
description: Build the map before hunting bugs. Scans the repos, records a test baseline, finds and verifies how the repos connect (APIs, shared database, copied code, env vars), traces user and background workflows through the code, and writes the invariants that must always hold. Use as phases 0-3 of an audit, or when asked to map how a system or several repos fit together.
---

# Audit map (phases 0 to 3)

Hunting without a map finds shallow bugs and every fix breaks something you did not know was
connected. This skill produces four things: an inventory, verified relations between repos,
workflows traced to the code, and invariants (rules that must always hold) with every code path that
can break them.

Scripts are in `<skill>/scripts/` (`<skill>` = the folder containing this SKILL.md). Run with
`node`. `<root>` is the folder containing the repos. Output goes to `<root>/.audit/`.
File formats: `references/formats.md`. If `.audit/STATE.md` does not exist, create it first:
`node <skill>/scripts/init.mjs <root>`.

## Phase 0. Recon and baseline

0. `node <skill>/scripts/fresh.mjs <root> --write`. Must say READY (see audit-run). Never map a stale clone.
1. `node <skill>/scripts/scan.mjs <root>` writes `inventory.md`. Read it fully.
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

1. `node <skill>/scripts/relations.mjs <root>` writes `relations.candidates.md`. Every row is a lead.
2. For each row: open **both ends**. Keep it only if they really talk to each other. Write a `REL-###`
   block in `relations.md` (format in `references/formats.md`) with the contract: request, response,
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

A workflow is one journey through the system, traced to the code. See `references/mapping-guide.md`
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
   examples are in `references/mapping-guide.md`. Each has: the rule, **enforced-at** (file:line and
   layer: UI, server, database rules), **bypass-paths**, and **check** (a command, test, or probe).
2. **Bypass-paths is the important part.** For each invariant, find *every* code path that can write
   the protected data. Search for the collection/table name and list each writer: client code,
   server routes, admin tools, cron jobs, offline replay, imports, other repos, scripts. Each writer
   that does not go through the enforcement point is a candidate bug. Put the candidates in
   `findings.md` as `candidate` immediately (class from audit-hunt's list).
3. Build the **coverage ledger** (`ledger.md`): one row per unit = a workflow slice in one repo, plus
   the hotspots from Phase 0. Add the risk: money/limits and access control first. Mark all
   `uncovered`.
4. Run `node <skill>/scripts/validate.mjs <root>`; fix errors. Tick phases 2 and 3 only when it passes.
5. In `STATE.md` write the Next action: "Phase 4: hunt unit X first" naming the riskiest unit.

## Quality bar

- A relation, workflow, or invariant with no `file:line` is not finished.
- Prefer fewer, correct entries to many guessed ones. A wrong map misleads every later phase.
- If the system is too big, map one repo pair or one product area end to end first, and say what you
  left out in `STATE.md`.
