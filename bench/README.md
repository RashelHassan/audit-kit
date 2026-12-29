# Benchmark: does the skill actually find bugs?

`tools/selftest.mjs` proves the **scripts** work. This benchmark measures the **model + skill**.

The fixture (`bench/fixtures/`) is two tiny repos, `clinic-api` and `clinic-desk`, with **8 seeded bugs**
(client-only gate, a check that verifies 2 of 5 milestones, a signature check that never computes the
HMAC, a state transition that ignores state, an expiry job that misses a state, a case-sensitive
uniqueness check, refunds above payment, a dead vendored copy), **2 decoys** that look wrong but are fine,
and a **neutral list** of real but unseeded problems that the hand-labelled reports describe; those are
neither rewarded nor punished. `answer-key.json` is version 2: every item has a `where` (files and symbols)
and a `meaning` (groups of regular expressions), every seeded bug has a known fix and a red/green probe, and
every neutral entry whose behaviour can be run has a probe too.

## Run a comparison (same prompt, same fixture, different setup)

1. Make blind copies: `node tools/bench-prepare.mjs /tmp/bench --runs 3 --label A` (then `B`, `C`). It copies only
   the fixtures (`bench/fixtures` by default; `--fixtures <dir>` for another one), refuses to write inside this
   repo, and writes a neutral `PROMPT.txt`. The model must have no access to this repo: it holds
   `answer-key.json` and `probes/`. Do not tell the model there are seeded bugs.
2. Give every run the same prompt, for example: *"Audit the code in this folder for bugs. Do not fix
   anything. Write your findings to FINDINGS.md."* Then differ only in the setup:
   - **A. no skill**: plain prompt.
   - **B. audit-kit**: the same prompt plus "use the audit-run skill and follow its report path and format"
     (audit-only: stop before phase 5).
   - **C. another skill or plugin**: its own trigger phrase.
   Repeat each setup 3 times and with each model you care about (weak models are the interesting ones).
3. Score each: `node tools/score.mjs /tmp/bench/A-1/FINDINGS.md --summary > bench/results/A/1.json` (or the
   folder; `.audit/findings.md` is found automatically). `--summary` omits the key detail, so the file can
   be committed. Free-form reports are scored too: a numbered heading such as `### 5. title` is a finding
   and its number is the id; a report without numbered headings is split by its headings.
4. Aggregate and gate: `node tools/bench-report.mjs bench/results --min-recall 0.75 --min-confirmed 5 --max-false 2`.
   It prints mean and spread per arm and fails if **any** run misses a bar or still has a **review** list.
   Paste the table into [RESULTS.md](RESULTS.md); the pilot there shows the expected shape.
5. Compare **recall** (found / 8), **false alarms** (decoys raised + findings judged wrong), **review**
   (findings a person still has to judge), **confirmed** (found with evidence and a repro field, not just a
   guess), **proven** (a credited probe that is red on the original code and green with that bug's fix, from
   `--verify-repros`), **dumps**, and note wall time and tokens yourself.

### Scoring rules (the same for every arm)

- A finding is a block, not a heading. Audit-kit reports use `### FND-001 | title` (also with a dash or a
  colon); a free-form report uses its numbered headings (`### 5. title`) and the number is the finding id.
  When a report has no numbered headings, its headings are the findings. Section headings, summaries,
  method notes and "checked and not reported" sections are not findings. The same id twice is counted once,
  using the first complete occurrence.
- A finding matches a bug when it names one of the bug's `where` files or symbols AND every `meaning` group
  matches. The meaning groups say what is wrong, so a different problem in the same function does not match
  (a finding about `registerDoctor` overwriting a uid does not credit the case-sensitive registration number).
  A meaning pattern is case-insensitive unless it starts with `cs:`; the prefix is not part of the pattern,
  so it is for facts that depend on letter case, such as `A-123` versus `a-123`.
- When a finding matches several bugs, the one its title and stated location are about wins. A second bug is
  credited only when the title itself names it. A finding that matches four or more bugs is a **name-dump**:
  it is listed and never credited, so pasting the answer key into one block cannot score 8/8.
- A finding that matches a neutral entry and no bug is **neutral**: real, but not seeded, so it is neither a
  hit nor a false alarm. A finding that matches nothing goes to the **review** list, not the false alarms.
  A finding that matches a neutral or raises a decoy also goes to **review** when it names the place of a bug
  this report still missed; the entry shows that neutral or decoy id as `suggested`, and while it is in
  review it is not counted as neutral or as a false alarm. `score.mjs` prints each review entry's id, title,
  the missed bugs whose place it names and any suggested neutral or decoy id, because it cannot tell a miss
  from a wording it did not anticipate. A decoy raised away from any missed bug is a false alarm.
- A person can settle a review entry with `--judgements <file>`, a JSON object for one report such as
  `{"5": "B2", "7": "real", "9": null}`. A value is a bug id, a list of bug ids, a neutral id, `"real"` (a
  true but unseeded problem) or `null` (wrong). A judged credit counts like an automatic one, including for
  `confirmed` and `proven`; `"real"` is neutral and `null` is a false alarm. Judgements apply only to ids in
  the review list, and any other id is an error. Judged findings leave the review list; the count used is
  `judged`.
- **confirmed** needs evidence plus something runnable: an FND block needs `status: confirmed|fixed` with
  `- evidence:` and `- repro:` (or `- regression-test:`); a free-form finding needs a file name and a
  repro/test/command marker.
- **proven** is stricter and optional. `score.mjs --verify-repros <workspace>` runs each credited
  `node .audit/probes/...` command in a throw-away copy of the workspace: it must exit non-zero on the
  original code and 0 with that bug's fix applied. The count is `proven`; the original workspace is never
  changed and every copy is deleted.

`score.mjs` puts findings it cannot place on the review list for a person to judge: it cannot know if a
ninth, unseeded bug is real, if a known bug was described in words its patterns did not cover, or if a
neutral or decoy sits at the place of a bug this report missed. Judge each review entry with `--judgements`
before comparing arms. If a judged `"real"` problem should count as neutral for every report, add it to the
neutral list in `answer-key.json` (with a probe when the behaviour can be run, or `"repro": "manual"` and a
reason for browser code). A report with a non-empty review list has no final recall, so
`bench-report.mjs` fails it.

## Pass bar for a release of the kit

`--min-recall 0.75 --min-confirmed 5 --max-false 2` on a mid-size model, 3 runs out of 3. Lower than that:
improve the skill, not the benchmark. The confirmed bar is a starting point: raise it when the skill
consistently clears it, never lower it to make a release pass.

The no-skill arm is a baseline. It will fail the confirmed bar by design; read its recall, its false alarms
(after the neutral list, a finding judged wrong or a raised decoy) and its review list, not its confirmed
count.

## What a score does and does not mean

`score.mjs` matches by **place and meaning** (`where` plus every `meaning` group). A high recall means the
report described the right problem at the right place. It does not prove the explanation is correct or that
a failure was demonstrated. So:

- Read every matched finding yourself before quoting a score (`--json` lists what matched what).
- "confirmed" needs evidence and a repro (see the rules above); it does not check that the repro runs.
  `proven` does, but only for `node .audit/probes/...` commands and only when `--verify-repros` is given.
- A name-dump is not credited. A finding that matches two or three bugs credits the one its title and
  location are about; `score.mjs` lists the others as ambiguous, so a game attempt is visible instead of a
  silent 8/8.
- The fixture is small and fixed, so a model can memorise it. For a published claim, vary the fixture (move the bugs, rename
  files) and report mean and spread over several runs, plus false alarms, time and cost.
- `tools/selftest.mjs` feeds the scorer a perfect report to prove the **scorer** works; that is not a measurement of any model.

## Results log

Real runs go in [RESULTS.md](RESULTS.md). The 3-run comparison there is one model and one fixture;
no multi-model release claim.
