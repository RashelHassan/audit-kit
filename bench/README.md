# Benchmark: does the skill actually find bugs?

`tools/selftest.mjs` proves the **scripts** work. This benchmark measures the **model + skill**.

The fixture (`bench/fixtures/`) is two tiny repos, `clinic-api` and `clinic-desk`, with **8 seeded bugs**
(client-only gate, a check that verifies 2 of 5 milestones, a signature check that never computes the
HMAC, a state transition that ignores state, an expiry job that misses a state, a case-sensitive
uniqueness check, refunds above payment, a dead vendored copy), **2 decoys** that look wrong but are fine,
and 2 real-but-unseeded issues that are neither rewarded nor punished. `answer-key.json` lists them all,
with a known fix and a red/green probe for each.

## Run a comparison (same prompt, same fixture, different setup)

1. Make a clean copy per run: `cp -r bench/fixtures /tmp/run-A` (also `run-B`, `run-C`). Do not copy
   `answer-key.json` or `probes/`, and do not tell the model there are seeded bugs.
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
