# Benchmark results

One block per release. Fill it only from real runs, never from the fixture authors' expectations.
The protocol is in [README.md](README.md); the bar is `--min-recall 0.75 --min-confirmed 5 --max-false 2`
on a mid-size model, 3 runs out of 3.

## Pilot (not a release claim)

One run, one model, one arm. It tests the pipeline; it does not measure the kit.

### 2026-12-29 — arm B (`audit-run`), `openhands/deepseek-v4.1-flash`

| | |
|---|---|
| Kit revision | `81ad0df` |
| Blind copy | `/tmp/bench-live/B-1` (outside the repo; no key, no probes) |
| Transcript | 21 actions, 1 `invoke_skill` (audit-run), 0 reads outside the copy |
| Recall | **8/8 = 1.00** |
| Confirmed (strict) | **0/8** |
| False alarms | **2** |
| Name-dumps / ambiguous / weak / duplicates | 0 / 0 / 2 / 5 |

`node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`
→ **FAIL** (`confirmed 0 < 5`).

**What happened.** The run found all eight seeded bugs, with file and line, the mechanism, a
reproduction snippet and the observed output. It followed the skill's phases (`STATE.md`: recon →
relations → workflows → invariants → hunt → report) and reproduced 16 findings.

It did not follow the skill's finding format. It wrote `### FND-001 — Critical — ...` prose sections to
`FINDINGS.md`, not the documented `### FND-001 | ...` blocks with `- status:` / `- evidence:` /
`- repro:` fields. The scorer therefore counts all eight as candidate-only, and the confirmed gate
fails. That is the correct verdict: the kit's `validate.mjs` would reject the report. Discovery was
strong; the output contract was not followed.

The two extra findings (a hard-coded default webhook secret; a router that maps every error to 400 and
leaks `e.message`) look real but are not in the key, so they count as false alarms. The key's precision
number is a lower bound.

**What it exposed.** The scorer did not parse `### FND-001 — ...` headings, so it first scored this
report 0/8. Fixed in `81ad0df`, with a regression test. `--summary` was added so a result can be
committed without the key's bug summaries. The report gate now also rejects a root-only `FINDINGS.md`
and prose blocks. The compliance run below tests whether the model follows the skill's path and
fields, not whether the scorer notices.

**Caveats.** n=1; no arm A or C baseline; the model is the same family as the auditor; the fixture is
fixed and public in this repo; the transcript check is a path grep, not a sandbox; `confirmed` checks
for fields, not that a repro runs. Do not quote this as evidence that the skill helps.

### 2026-12-29 — compliance run, arm B (`audit-run`), `openhands/deepseek-v4.1-flash`

Same model and fixture, after the report gate (`eb4d6a2`) and the arm B prompt line. One run.

| | |
|---|---|
| Kit revision | `eb4d6a2` |
| Blind copy | `/tmp/bench-compliance/B-1` (outside the repo; no key, no probes) |
| Transcript | 42 actions, 1 `invoke_skill` (audit-run), 0 reads outside the copy; `validate.mjs` 7×, `report.mjs` 2× |
| Recall | **7/8 = 0.88** (missed B5) |
| Confirmed (strict) | **7/8** |
| False alarms | **1** (hard-coded webhook secret, not in the key) |
| Name-dumps / ambiguous / weak / duplicates | 0 / 0 / 0 / 6 |
| Validator | `OK: no errors`; ledger 100% |
| Source edits | none (`git status` clean in both repos) |
| Score JSON | `bench/results/B-compliance/2026-12-29-deepseek-v4.1-flash-2.json` |

`node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`
→ **PASS** for this run.

**What changed.** The model wrote `.audit/findings.md` in the documented shape, ran `validate.mjs`
until it passed, ran `report.mjs`, and copied the report to `FINDINGS.md`. The gate/prompt fix did
what it was meant to do: the same model that wrote prose in the pilot now produced field-valid
findings.

**What it did not show.** One run, one model, one fixture; the same family as the auditor. B5
(`expireHolds` leaves `checkout` holds forever) was missed; the pilot found it. Do not read the jump
from 0 to 7 confirmed as a skill effect: the pilot and this run used different prompts (the pilot did
not say "follow the skill's report path and format") and different gates. This is a pipeline
compliance check, not an A/B measurement.

## 3-run comparison (2026-12-29)

Three fresh conversations per arm, same model and fixture. A is no skill; B installs the six audit
skills and adds "use the audit-run skill and follow its report path and format" to the same prompt.
Every run is a separate conversation; no run saw the answer key or another run's copy.

| date | kit commit | model | arm | runs | recall mean (min–max) | confirmed mean | false alarms mean (max) | notes |
|---|---|---|---|---|---|---|---|---|
| 2026-12-29 | `8c60a9b` | `openhands/deepseek-v4.1-flash` | A (no skill) | 3 | 0.96 (0.88–1.00) | 1.3 | 3.7 (6) | baseline; fails the skill bar by design |
| 2026-12-29 | `8c60a9b` | `openhands/deepseek-v4.1-flash` | B (`audit-run`) | 3 | 0.88 (0.75–1.00) | 6.7 | 1.3 (2) | passes the bar; 3 fresh conversations |

| run | found | confirmed | recall | false alarms | dumps | weak | duplicates | note |
|---|---|---|---|---|---|---|---|---|
| A-1 | 7/8 | 0 | 0.88 | 6 | 0 | 3 | 5 | B6 missed; all found are candidate-only |
| A-2 | 8/8 | 2 | 1.00 | 3 | 0 | 1 | 11 | B2/B3 confirmed; one decoy rejected |
| A-3 | 8/8 | 2 | 1.00 | 2 | 3 | 2 | 8 | B2/B3 confirmed; 3 name-dumps |
| B-1 | 7/8 | 7 | 0.88 | 2 | 0 | 1 | 7 | B4 missed |
| B-2 | 6/8 | 6 | 0.75 | 1 | 0 | 1 | 5 | B4 and B6 missed |
| B-3 | 8/8 | 7 | 1.00 | 1 | 1 | 1 | 3 | B6 candidate-only; 1 name-dump |

`node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`
→ **FAIL** for arm A (expected: it is the no-skill baseline), **PASS** for B and B-compliance.
The prior single compliance run is kept under `bench/results/B-compliance` and is not part of the
three-run B average.

**What the averages say.** Discovery is close: A 0.96, B 0.88. The skill did not improve recall in
this sample; B-2 missed two bugs that A-2/A-3 found. The difference is the output contract: A 1.3
confirmed vs B 6.7, A 3.7 false alarms vs B 1.3, A 1.0 name-dumps vs B 0.3. The no-skill reports are
mostly candidate-only because they do not use the kit's fields or a command/test per finding; A-2/A-3
get two confirmed (B2/B3) where the prose happens to include a command.

**Caveats.** One model, one fixture, n=3 per arm; the model is the same family as the auditor; the
fixture is fixed and public in this repo. The recall difference is one bug in one run; do not read
it as a skill penalty. The confirmed gain is a contract gain, not proof of better discovery.

## How to fill a row

```
node tools/bench-prepare.mjs /tmp/bench --runs 3 --label A     # then B (audit-kit), C (another skill)
# run each arm with the same PROMPT.txt; save each report as /tmp/bench/A-1/FINDINGS.md
mkdir -p bench/results/A bench/results/B bench/results/C
node tools/score.mjs /tmp/bench/A-1/FINDINGS.md --summary > bench/results/A/1.json
node tools/score.mjs /tmp/bench/A-2/FINDINGS.md --summary > bench/results/A/2.json
node tools/score.mjs /tmp/bench/A-3/FINDINGS.md --summary > bench/results/A/3.json
node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2
```

`--summary` writes counts only. Do not commit `--json` output: it contains the key's bug summaries.
Paste the report table above; the summary JSONs can be committed with the row.

## What not to claim

- A score is file-plus-keyword matching. Read every matched finding before quoting it.
- The fixture is small and fixed: a model can memorise it. For a published claim, vary the fixture
  (move the bugs, rename files) and report mean and spread over several runs, plus time and cost.
- The answer key is in this repository. A model with web access can read it, so a run is only blind
  when the model has no access to this repo. `npm pack` excludes `bench/` for that reason.
- The pilot found 8/8 but confirmed 0 because the report did not use the kit's fields. That is a format
  failure, not a discovery failure, and it is not evidence that the skill helps.
