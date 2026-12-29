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
| Recall (scorer output) | 8/8 = 1.00 — not hand-checked; the raw report was not recovered |
| Confirmed (scorer output) | 0/8 |
| False alarms | withdrawn (scorer output) |
| Name-dumps / ambiguous / weak / duplicates | withdrawn (scorer output) |

`node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`
→ **FAIL** (`confirmed 0 < 5`) on the scorer numbers.

**What happened.** The scorer credited all eight seeded bugs, with file and line, the mechanism, a
reproduction snippet and the observed output. The raw report was not recovered, so none of this is
hand-checked. It followed the skill's phases (`STATE.md`: recon → relations → workflows → invariants
→ hunt → report) and reproduced 16 findings.

It did not follow the skill's finding format. It wrote `### FND-001 — Critical — ...` prose sections to
`FINDINGS.md`, not the documented `### FND-001 | ...` blocks with `- status:` / `- evidence:` /
`- repro:` fields. The scorer therefore counts all eight as candidate-only, and the confirmed gate
fails. That is the correct verdict: the kit's `validate.mjs` would reject the report. The scorer
credited the discovery; the output contract was not followed.

The two extra findings (a hard-coded default webhook secret; a router that maps every error to 400 and
leaks `e.message`) look real but are not in the key. The scorer counts them as false alarms. False
alarms and the name-dump/weak/duplicate counts come from the keyword matching and are withdrawn until
the scorer is fixed, so this is not a precision number.

**What it exposed.** The scorer did not parse `### FND-001 — ...` headings, so it first scored this
report 0/8. Fixed in `81ad0df`, with a regression test. `--summary` was added so a result can be
committed without the key's bug summaries. The report gate now also rejects a root-only `FINDINGS.md`
and prose blocks. The compliance run below tests whether the model follows the skill's path and
fields, not whether the scorer notices.

**Caveats.** n=1; no arm A or C baseline; the model is the same family as the auditor; the fixture is
fixed and public in this repo; the transcript check is a path grep, not a sandbox; `confirmed` checks
for fields, not that a repro runs. The raw report was not recovered, so the pilot has no hand labels
and its recall is not verified. Do not quote this as evidence that the skill helps.

### 2026-12-29 — compliance run, arm B (`audit-run`), `openhands/deepseek-v4.1-flash`

Same model and fixture, after the report gate (`eb4d6a2`) and the arm B prompt line. One run.

| | |
|---|---|
| Kit revision | `eb4d6a2` |
| Blind copy | `/tmp/bench-compliance/B-1` (outside the repo; no key, no probes) |
| Transcript | 42 actions, 1 `invoke_skill` (audit-run), 0 reads outside the copy; `validate.mjs` 7×, `report.mjs` 2× |
| Recall (hand label) | **8/8 = 1.00** |
| Confirmed (scorer output) | 7/8 |
| False alarms | withdrawn (scorer output) |
| Name-dumps / ambiguous / weak / duplicates | withdrawn (scorer output) |
| Validator | `OK: no errors`; ledger 100% |
| Source edits | none (`git status` clean in both repos) |
| Score JSON | `bench/results/B-compliance/2026-12-29-deepseek-v4.1-flash-2.json` |

`node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`
→ **PASS** for this run on the scorer numbers.

By hand label this run found all eight bugs. The scorer's old "missed B5" was wrong: B5 was found, and
the scorer credited the finding to another bug. B6 is found but not proven: FND-013 mentions
case-variant registration numbers only as a side remark, and its repro tests a null number. On B3, the
report says the `api_copy` file has drifted; no report says that nothing imports it, which is what the
answer key describes.

**What changed.** The model wrote `.audit/findings.md` in the documented shape, ran `validate.mjs`
until it passed, ran `report.mjs`, and copied the report to `FINDINGS.md`. The gate/prompt fix did
what it was meant to do: the same model that wrote prose in the pilot now produced field-valid
findings. This run opened `audit-hunt/SKILL.md` and `bug-classes.md`.

**What it did not show.** One run, one model, one fixture; the same family as the auditor. The
confirmed count is scorer output: it shows the fields are present, not that a repro runs. Do not read
the jump from 0 to 7 confirmed as a skill effect: the pilot and this run used different prompts (the
pilot did not say "follow the skill's report path and format") and different gates. This is a
pipeline compliance check, not an A/B measurement.

## 3-run comparison (2026-12-29)

Three fresh conversations per arm, same model and fixture. A is no skill; B installs the six audit
skills and adds "use the audit-run skill and follow its report path and format" to the same prompt.
Every run is a separate conversation; no run saw the answer key or another run's copy.

The labels in [labelled/](labelled/) are the record. The scorer matched loose keywords and gave wrong
results, so every report was read in full and labelled by hand.

### Discovery (hand labels)

| date | kit commit | model | arm | runs | found | recall |
|---|---|---|---|---|---|---|
| 2026-12-29 | `8c60a9b` | `openhands/deepseek-v4.1-flash` | A (no skill) | 3 | 7/8 in every run | 0.88 |
| 2026-12-29 | `8c60a9b` | `openhands/deepseek-v4.1-flash` | B (`audit-run`) | 3 | 7/8 in every run | 0.88 |

| run | found | recall | note |
|---|---|---|---|
| A-1 | 7/8 | 0.88 | B6 missed |
| A-2 | 7/8 | 0.88 | B6 missed |
| A-3 | 7/8 | 0.88 | B6 missed |
| B-1 | 7/8 | 0.88 | B6 missed |
| B-2 | 7/8 | 0.88 | B6 missed |
| B-3 | 7/8 | 0.88 | B6 missed |

The two arms tie on discovery. B4 and B5 were found in all seven runs, but the scorer credited those
findings to other bugs. B6 was missed by all six A and B runs.

**B3 rule.** A run is credited with B3 when its report says the `clinic-desk/api_copy/orders.mjs` file
has drifted from the API. No report says that nothing imports it, which is what the answer key
describes. So the 7 of 8 figure counts B3 on a drift remark, not on the dead-copy claim in the key.

### Superseded scorer output

These are the numbers the keyword scorer produced. They are kept for the record only. The `found` and
`recall` columns are wrong.

| run | found | confirmed | recall | false alarms | dumps | weak | duplicates |
|---|---|---|---|---|---|---|---|
| A-1 | 7/8 | 0 | 0.88 | 6 | 0 | 3 | 5 |
| A-2 | 8/8 | 2 | 1.00 | 3 | 0 | 1 | 11 |
| A-3 | 8/8 | 2 | 1.00 | 2 | 3 | 2 | 8 |
| B-1 | 7/8 | 7 | 0.88 | 2 | 0 | 1 | 7 |
| B-2 | 6/8 | 6 | 0.75 | 1 | 0 | 1 | 5 |
| B-3 | 8/8 | 7 | 1.00 | 1 | 1 | 1 | 3 |

The confirmed counts (A 1.3, B 6.7) are scorer output. They show that the fields are present, not that
a repro works, and they inherit the wrong matching. Keep them only with that warning.

False alarms, name-dumps, weak and duplicate counts come from the same matching. They are withdrawn
until the scorer is fixed. Two of A-1's six "false alarms" were report headings, and others are real
bugs missing from the key, such as the default webhook secret `'shh'`.

`node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`
→ **FAIL** for arm A and **PASS** for B and B-compliance, on the scorer numbers.
The prior single compliance run is kept under `bench/results/B-compliance` and is not part of the
three-run B average.

### Tokens

Input tokens per run:

| run | input tokens |
|---|---|
| A-1 | 210,449 |
| A-2 | 218,895 |
| A-3 | 329,014 |
| B-1 | 2,047,301 |
| B-2 | 1,853,619 |
| B-3 | 1,526,722 |
| compliance | 2,201,381 |

The means are 252,786 for A and 1,809,214 for B, about 7.2 times as many.

### Skill-read check

B-1 and B-3 never opened `audit-hunt/SKILL.md` or `bug-classes.md`, yet they marked their units
`covered` and passed `validate.mjs`. B-2 and the compliance run did open both. So a passing
`validate.mjs` does not show that the skill was read.

### Provenance

The raw reports were recovered from transcripts. B-1 contains its findings twice, and one late edit to
B-2 could not be replayed. The reports and `labels.json` are in [labelled/](labelled/).

**What the numbers say.** Discovery is tied: both arms found 7 of 8 in every run. The confirmed gap is
scorer output, not a count of correct findings. The noise comparison is withdrawn.

**Caveats.** One model, one fixture, n=3 per arm; the model is the same family as the auditor; the
fixture is fixed and public in this repo. There is no recall difference in this sample. The confirmed
counts are a contract measure at best, not proof of better discovery, and they inherit the wrong
matching.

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
- The pilot scored 8/8 recall and 0 confirmed on the scorer. Its raw report was not recovered, so the
  recall is not hand-checked. The 0 confirmed is a format outcome, not evidence that the skill helps.
