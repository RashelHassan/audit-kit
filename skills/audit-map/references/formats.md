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
- what: POST /api/storage/reserve
- provider: repoB path/to/handler.ts:120
- consumer: repoA path/to/client.ts:44
- contract: request {id, bytes}; response {remaining}; errors 413 full
- drift-risk: types copied by hand in both repos
```

`kind` is one of: `pkg`, `http`, `data`, `env`, `dup`, `host`, `event`, `other`.

## workflows.md

```
### WF-01 | User uploads a file
- actor: signed-in user (browser)
- touches: repoA, repoB
- data: files, storage usage
1. repoA src/ui/Upload.tsx:210  click Upload
2. repoA src/services/files.ts:88  POST /api/storage/reserve   (REL-001)
3. repoB api/storage.ts:140  transaction: add to usage + write reservation
4. repoA src/services/files.ts:102  write the file record to the database
- failure-points: network drop between 2 and 4; double click; offline
```

## invariants.md

```
### INV-001 | A file exists only if its size was added to the usage total once
- enforced-at: database rules, line 84; api/storage.ts:140 (server)
- bypass-paths: direct client write; replay of offline work; admin script
- check: .audit/repro.txt entry INV-001   (or a test path)
```

## ledger.md

A markdown table. One row per *coverage unit* (a workflow slice in one repo, or a risky area).

```
| unit | repo | workflow | status | notes |
|---|---|---|---|---|
| storage reserve API | repoB | WF-01 | covered | FND-003, FND-004 |
| replay of offline work | repoA | WF-01 | uncovered | |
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
- class: limits            # one bug class from the hunt checklist
- where: api/storage.ts:140   # path:line of the code; validate.mjs checks the file and line exist (an error once confirmed)
- preconditions: who can trigger it and what must already be true (e.g. any signed-in user; needs edit access to one shared folder)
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
FND-001 | repoB | bun test tests/storage.test.ts -t "double reserve"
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
- files: api/storage.ts, tests/storage.test.ts
- change: one line
- callers re-checked: output of impact.mjs, with the result for each neighbour
- tests run: command and result (before: red, after: green, neighbours: green)
- sweep: PASS (all repro lines) / list of failures
```
