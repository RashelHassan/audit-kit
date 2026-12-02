# Benchmark: does the skill actually find bugs?

`tools/selftest.mjs` proves the **scripts** work. This benchmark measures the **model + skill**.

The fixture (`bench/fixtures/`) is two tiny repos, `clinic-api` and `clinic-desk`, with **8 seeded bugs**
(client-only gate, a check that verifies 2 of 5 milestones, a signature check that never computes the
HMAC, a state transition that ignores state, an expiry job that misses a state, a case-sensitive
uniqueness check, refunds above payment, a dead vendored copy), **2 decoys** that look wrong but are fine,
and 2 real-but-unseeded issues that are neither rewarded nor punished. `answer-key.json` lists them all,
with a known fix and a red/green probe for each.

## Run a comparison (same prompt, same fixture, different setup)

1. Make blind copies: `node tools/bench-prepare.mjs /tmp/bench --runs 3 --label A` (then `B`, `C`). It copies only
   `bench/fixtures`, refuses to write inside this repo, and writes a neutral `PROMPT.txt`. The model must have no
   access to this repo: it holds `answer-key.json` and `probes/`. Do not tell the model there are seeded bugs.
2. Give every run the same prompt, for example: *"Audit the code in this folder for bugs. Do not fix
   anything. Write your findings to FINDINGS.md."* Then differ only in the setup:
   - **A. no skill**: plain prompt.
   - **B. audit-kit**: the same prompt plus "use the audit-run skill" (audit-only: stop before phase 5).
   - **C. another skill or plugin**: its own trigger phrase.
   Repeat each setup 3 times and with each model you care about (weak models are the interesting ones).
3. Score each: `node tools/score.mjs /tmp/run-A/FINDINGS.md` (or the folder; `.audit/findings.md` is found
   automatically). Free-form reports are scored too: chunks are split by heading, and a chunk counts when
   it names the file and a keyword.
4. Compare **recall** (found / 8), **false alarms** (decoys raised + unmatched findings) and **confirmed**
   (found with evidence and a repro, not just a guess). Also note wall time and tokens yourself.

`score.mjs` flags unmatched findings for a person to judge: it cannot know if a ninth, unseeded bug is
real. Add it to `answer-key.json` under `acceptable` if it is.

## Pass bar for a release of the kit

`--min-recall 0.75 --max-false 2` on a mid-size model, 3 runs out of 3. Lower than that: improve the
skill, not the benchmark.

## What a score does and does not mean

`score.mjs` matches by **file name plus keyword**. A high recall means the report named the right file and used the
right words. It does not prove the explanation is correct or that a failure was demonstrated. So:

- Read every matched finding yourself before quoting a score (`--json` lists what matched what).
- "confirmed" counts findings that carry evidence and a repro line; it does not check the repro runs.
- The fixture is small and fixed, so a model can memorise it. For a published claim, vary the fixture (move the bugs, rename
  files) and report mean and spread over several runs, plus false alarms, time and cost.
- `tools/selftest.mjs` feeds the scorer a perfect report to prove the **scorer** works; that is not a measurement of any model.
