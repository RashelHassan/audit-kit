# Benchmark results

One block per release. Fill it only from real runs, never from the fixture authors' expectations.
The protocol is in [README.md](README.md); the bar is `--min-recall 0.75 --min-confirmed 5 --max-false 2`
on a mid-size model, 3 runs out of 3.

| date | kit commit | model | arm | runs | recall mean (min–max) | confirmed mean | false alarms mean (max) | notes |
|---|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | — | not measured yet |

## How to fill a row

```
node tools/bench-prepare.mjs /tmp/bench --runs 3 --label A     # then B (audit-kit), C (another skill)
# run each arm with the same PROMPT.txt; save each report as /tmp/bench/A-1/FINDINGS.md
mkdir -p results/A results/B results/C
node tools/score.mjs /tmp/bench/A-1/FINDINGS.md --json > results/A/1.json
node tools/score.mjs /tmp/bench/A-2/FINDINGS.md --json > results/A/2.json
node tools/score.mjs /tmp/bench/A-3/FINDINGS.md --json > results/A/3.json
node tools/bench-report.mjs results --min-recall 0.75 --min-confirmed 5 --max-false 2
```

Paste the report table above, then delete `results/` (it is not committed).

## What not to claim

- A score is file-plus-keyword matching. Read every matched finding before quoting it.
- The fixture is small and fixed: a model can memorise it. For a published claim, vary the fixture
  (move the bugs, rename files) and report mean and spread over several runs, plus time and cost.
- The answer key is in this repository. A model with web access can read it, so a run is only blind
  when the model has no access to this repo. `npm pack` excludes `bench/` for that reason.
