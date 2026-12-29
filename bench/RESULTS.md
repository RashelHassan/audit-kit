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
| Score JSON | `bench/results/B/2026-12-29-deepseek-v4.1-flash-1.json` |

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
and prose blocks, so the next run tests whether the model follows the skill's path and fields, not
whether the scorer notices.

**Caveats.** n=1; no arm A or C baseline; the model is the same family as the auditor; the fixture is
fixed and public in this repo; the transcript check is a path grep, not a sandbox; `confirmed` checks
for fields, not that a repro runs. Do not quote this as evidence that the skill helps.

## Release results

| date | kit commit | model | arm | runs | recall mean (min–max) | confirmed mean | false alarms mean (max) | notes |
|---|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | — | not measured yet |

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
