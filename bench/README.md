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
   - **B. audit-kit**: the same prompt plus "use the audit-run skill and follow its report path and format"
     (audit-only: stop before phase 5).
   - **C. another skill or plugin**: its own trigger phrase.
   Repeat each setup 3 times and with each model you care about (weak models are the interesting ones).
3. Score each: `node tools/score.mjs /tmp/bench/A-1/FINDINGS.md --summary > bench/results/A/1.json` (or the
   folder; `.audit/findings.md` is found automatically). `--summary` omits the key detail, so the file can
   be committed. Free-form reports are scored too: chunks are split by heading, then paragraphs.
4. Aggregate and gate: `node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`.
   It prints mean and spread per arm and fails if **any** run misses a bar. Paste the table into
   [RESULTS.md](RESULTS.md); the pilot there shows the expected shape.
5. Compare **recall** (found / 8), **false alarms** (decoys raised + unmatched findings), **confirmed**
   (found with evidence and a repro, not just a guess), **dumps**, and note wall time and tokens yourself.

### Scoring rules (the same for every arm)

- A chunk matches a bug when it names one of the bug's files AND at least two of its keywords (one when the
  bug has only one keyword). The keywords are in `answer-key.json`.
- One chunk credits at most one bug. A chunk that matches four or more bugs is a **name-dump**: it is
  listed and never credited, so pasting the answer key into one block cannot score 8/8.
- A chunk that matches two or three bugs credits the best match; ties are broken by the earliest keyword,
  so "cancelOrder ... refunded" credits cancel, not refund.
- **confirmed** needs evidence plus something runnable: an FND block needs `status: confirmed|fixed` with
  `- evidence:` and `- repro:` (or `- regression-test:`); a free-form finding needs a file name and a
  repro/test/command marker.

`score.mjs` flags unmatched findings for a person to judge: it cannot know if a ninth, unseeded bug is
real. Add it to `answer-key.json` under `acceptable` if it is.

## Pass bar for a release of the kit

`--min-recall 0.75 --min-confirmed 5 --max-false 2` on a mid-size model, 3 runs out of 3. Lower than that:
improve the skill, not the benchmark. The confirmed bar is a starting point: raise it when the skill
consistently clears it, never lower it to make a release pass.

The no-skill arm is a baseline. It will fail the confirmed bar by design; read its recall and false
alarms, not its confirmed count.

## What a score does and does not mean

`score.mjs` matches by **file name plus keywords** (at least two, or one when the bug has only one). A high recall means the report named the right file and used the
right words. It does not prove the explanation is correct or that a failure was demonstrated. So:

- Read every matched finding yourself before quoting a score (`--json` lists what matched what).
- "confirmed" needs evidence and a repro (see the rules above); it does not check that the repro runs.
- A name-dump is not credited, and a two- or three-bug paragraph credits only its best match; `score.mjs`
  lists both, so a game attempt is visible instead of a silent 8/8.
- The fixture is small and fixed, so a model can memorise it. For a published claim, vary the fixture (move the bugs, rename
  files) and report mean and spread over several runs, plus false alarms, time and cost.
- `tools/selftest.mjs` feeds the scorer a perfect report to prove the **scorer** works; that is not a measurement of any model.

## Results log

Real runs go in [RESULTS.md](RESULTS.md). The 3-run comparison there is one model and one fixture;
no multi-model release claim.
