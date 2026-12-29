---
name: ui-audit
description: Audit the UI and UX of a web app or site as a senior product designer would. Scans the code for palette, type, spacing and accessibility drift, captures screenshots at phone, tablet and desktop in light and dark and in empty, error and offline states, walks the core tasks like a real user, and writes prioritised findings with evidence. Use when asked to review, audit or critique a UI, check design consistency or accessibility, or when the design looks inconsistent or generic.
---

# UI/UX audit

An audit that only reads code misses what users see; one that only looks at pictures misses why it
is wrong. This skill does both, and it is honest about what it could not see.

`<skill>` = the folder containing this SKILL.md. `<repo>` = the app's repo. Run scripts with `node`
(18+). Output goes to `<repo>/.audit/ui/` (or `<root>/.audit/ui/` when it sits beside a bug-hunt audit); the scripts
add `.audit/` to the repo's local-only git exclude, so nothing leaks into commits. Say so if asked.
References: `references/checklist.md` (what to check), `references/palette-and-tokens.md`,
`references/states-and-stress.md`, `references/i18n-scripts.md`.

## Rules

1. **Look before you judge.** A finding is `open` only if you saw it (screenshot, rendered DOM, or
   computed value). A finding from code alone is `not-seen`: say so in its evidence.
2. **Judge against the product's own rules,** not your taste: its tokens, DESIGN.md, existing
   components, brand colour. Where it has none, that is itself finding number one.
3. **Few and important.** The report names the problems that matter most, in order. Merge duplicates.
   A list of 80 nitpicks is a failed audit.
4. **Change nothing.** This skill only reports. Fixing is the **ui-fix** skill, after the person picks.
5. **Do not invent content.** No fake testimonials, numbers or logos in suggestions.

## Phase 0. Pre-flight (5 minutes)

Write `ui/state.md` with, one line each:
- **Purpose**: what the app is for, who uses it (the persona), the one thing they must be able to do.
- **Core tasks**: 3 to 5 journeys the persona does daily (for example "create and save a record").
- **How to run it**: dev server command and URL, or a deployed URL. Login method (test account? a saved
  browser session?). Never use real users' data or production credentials; ask for a test account.
- **Seeing**: can you view images? If **no** (text-only model), you are in **no-vision mode**: rely on
  `ui-gates.md`, the inventory, and DOM/computed-style facts; ask the person to open the screenshots
  listed in `ui-gates.md` and describe or paste back what looks wrong; mark everything unseen `not-seen`.
- **Languages and scripts** shown to users (for example Arabic + English) and whether RTL is needed.

## Phase 1. Inventory the code

```
node <skill>/scripts/ui-inventory.mjs <repo> --out <repo>/.audit/ui
```

Read `ui-inventory.md`, especially **Top things to look at first** and the **Palette report**. Read the
repo's design tokens file and DESIGN.md if any. Then run:

```
node <skill>/scripts/contrast.mjs --css <path to the main css file with the tokens>
```

Write what you learned into `ui/state.md`: the brand colour, the token system (or its absence), the
biggest mismatches, and the 5 to 10 screens that matter most (from "Screens").

## Phase 2. Capture

Needs Playwright (`npm i -D playwright`, `npx playwright install chromium`; optional `npm i -D axe-core`).
If it cannot be installed, say so, stay in code-only mode, and mark findings `not-seen`.

```
node <skill>/scripts/shoot.mjs --base <url> --routes "/,/screen-a,/screen-b" --out <repo>/.audit/ui
```

Defaults: widths 375, 768, 1440; light and dark. Options: `--storage state.json` (a saved login),
`--actions actions.json` (states: empty, error, loading, filled; see `references/states-and-stress.md`),
`--offline`, `--reduced-motion`, `--ignore <text>` (known noise such as blocked font hosts).
Apps without URL routes (tabs switched by state): use `--actions` with click steps to reach each screen.

**App cannot run** (no install, no network)? Stay code-only, but you can still get facts:
`node <skill>/scripts/tw-pairs.mjs <repo>/src --theme-css <main css> --out pairs.txt` resolves every
text-colour/background class pair to hex (Tailwind v4 palette plus the app's own `--color-*` tokens), then
`node <skill>/scripts/contrast.mjs --pairs pairs.txt` gives the ratios. It only pairs colours that sit in the
same class string; a text colour whose background comes from a parent (listed as "not paired") you check by
hand: `contrast.mjs '#fg' '#bg'`. Never use remembered hex values: Tailwind v3 and v4 shades differ.
For a suspected layout bug, build a tiny HTML replica of just that positioning rule, render it with
Playwright at 375 and 1440, and say in the evidence that it is a replica, not the app. Verdict is
`Incomplete` and unseen findings stay `not-seen`.

Open `ui-gates.md`. **Hard gates** (any failure is a finding): console errors 0; no 5xx or failed
requests; no horizontal overflow; axe critical 0; axe serious 0. Each gate is PASS, FAIL or **NOT RUN**: when axe-core is
missing the axe gates are NOT RUN and the script exits 1 (`--no-axe` accepts that on purpose). Never report NOT RUN as a
pass; say the accessibility scan did not happen. Then **open the screenshots** for the
screens that matter, at least the phone and desktop of each, light and dark.

## Phase 3. Walk like a user (interaction first)

A static review cannot say whether the app works for a person. For each core task:

1. Start where the persona starts. Do the task with the real controls (click, type, tab, press Enter).
2. Count steps and moments of doubt: where would a first-time user hesitate, misclick, or not know
   what happened? Note every control that produces **no visible change**.
3. Do it again with the **keyboard only**, then at **375 px**, then with **long text** (long names,
   long words in each script), then **offline**.
4. Try to break it: empty submit, wrong input, back button, reload mid-task, double click.
Write each friction point down with the exact steps.

## Phase 4. Check

Go through `references/checklist.md` for each screen that matters, using the screenshots, the gates
and the walk. For colour and consistency problems use `references/palette-and-tokens.md`. For other
scripts and languages use `references/i18n-scripts.md`.

Record each problem in `<repo>/.audit/ui/findings.md`:

```
### UXF-001 | Short title
- status: open            # open | fixed | wontfix | not-seen
- severity: high          # critical | high | medium | low
- surface: /screen-a @375 dark, state: error
- evidence: .audit/ui/shots/screen-a__375__dark.png ; src/components/Foo.tsx:120
- problem: what is wrong and who it hurts, in one or two sentences
- suggestion: the smallest fix, in the product's own tokens/components
- fixed-in: (filled by ui-fix: files + after-screenshot)
```

Severity: **critical** = users cannot complete a core task, or text unreadable, or data lost;
**high** = serious confusion, failed contrast on main text, broken layout on phone, hard gate failure;
**medium** = inconsistency or friction users notice; **low** = polish.

Before finishing, delete findings that are generic ("could be nicer"), duplicates, or not tied to
evidence. Keep the list short.

## Phase 5. Report

Write `<repo>/.audit/ui/report.md`:

1. **Verdict** (one of: Pass, Conditional pass, Fail, Incomplete) with one sentence why. `Incomplete`
   if you could not capture or walk the core tasks.
2. **Top 5** problems in order of impact, each one line plus its UXF id.
3. **Hard gates** result (copy the PASS/FAIL list).
4. **Quick wins** (under a day), **structural changes** (a week), **polish**.
5. **What I could not see** (no vision, no login, states not reached).
6. A short paragraph: would a first-time user be satisfied using this?

Run `node <skill>/scripts/validate.mjs <root>` if present (checks the findings format) and tell the
person where the report is, with the top 5 in your reply. Offer **ui-fix** for the ones they pick.
