# AGENTS.md

Read this before changing the kit.

## The one rule

Edit `core/` (and a skill's `SKILL.md` / `references/` when the change is specific to that skill), never a
generated copy under `skills/<name>/scripts/`. `tools/sync.mjs` copies `core/` into every skill; a hand
edit there is overwritten, and `tools/check.mjs` fails on the drift.

`tools/plan.mjs` is the single list of what each skill ships. Adding a shared script means adding it to
the plan, then running sync. Do not add a second copy of the file map.

## The gate

```
node tools/sync.mjs && node tools/check.mjs && node tools/build-playbook.mjs && node tools/selftest.mjs
```

`npm test` runs `check` + `selftest` (the two that do not rewrite files). CI runs the full sequence on
Node 18/20/22/24 on Linux, macOS and Windows.

A bug-hunt audit keeps its findings in `.audit/findings.md`; a root `FINDINGS.md` is a copy. `validate.mjs`
fails when the only report is at the root, so an audit cannot end with an unchecked report.

## Layout

- `core/scripts/` — bug-hunt scripts: `init`, `scan`, `relations`, `impact`, `validate`, `sweep`, `report`,
  `fresh`, `delta`, `probe-mockdb`, and the TypeScript helpers.
- `core/ui-scripts/` — UI scripts: `ui-inventory`, `contrast`, `tw-pairs`, `shoot`.
- `core/scripts/lib/common.mjs` and `core/ui-scripts/lib/common.mjs` — one shared lib shipped as a single
  file; keep the two copies identical (`check.mjs` enforces it).
- `core/FORMATS.md` — the `.audit/` file formats every bug-hunt skill cites.
- `skills/<name>/` — generated scripts plus hand-written `SKILL.md` and `references/`.
- `bench/` — seeded fixture and answer key. Never give it to a model being benchmarked; `npm pack`
  excludes it through the `files` allowlist in `package.json`.

## Conventions

- Zero runtime dependencies, Node 18+, `node:` built-ins only. No build step for the scripts.
- Every CLI script prints a usage line for `--help` and exits 0.
- Fail closed: a check that did not run is `NOT RUN`, never `PASS`; a missing tool or a timeout is a
  failure to verify, not a pass.
- Keep functions small and the style plain: no framework, no clever abstractions.
- Keep the kit project-neutral: examples in `core/`, `skills/` and `README.md` never name a real project, and
  never describe the `bench/` fixture or its bugs.

## Benchmark

`node tools/bench-prepare.mjs <out> --runs 3 --label A` makes blind copies; `score.mjs` scores one run;
`bench-report.mjs` aggregates per arm and fails if any run misses the bar. Real runs go in
`bench/RESULTS.md`; it holds the pilot, the compliance run, and the 3-run A/B comparison. One model,
one fixture; not a multi-model release claim. The fixture is fixed, so a model can memorise it.
