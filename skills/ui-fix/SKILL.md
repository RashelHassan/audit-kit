---
name: ui-fix
description: Fix UI/UX audit findings in the product's own design system, one at a time, and prove each fix with before/after screenshots and the gates. Redesigns palettes through tokens only after the person approves. Use after a ui-audit, or when asked to polish, clean up, tighten or fix the look of a screen, page or component.
---

# UI fix

Turns `ui/findings.md` into shipped changes without making the UI less consistent. Every fix uses
the product's own tokens and components, is checked rendered, and is recorded.

`<skill>` = the folder containing this SKILL.md; `<repo>` = the app's repo. The audit's output is in
`<repo>/.audit/ui/` (`findings.md`, `ui-inventory.md`, `ui-gates.md`, `shots/`). The scripts of
**ui-audit** (`ui-inventory.mjs`, `shoot.mjs`, `contrast.mjs`) are copied into `<skill>/scripts/`.

## Before changing anything

1. **Pick** with the person: show the open findings in order (severity, then how many screens it
   affects) and ask which to do. If they say "all", start at the top.
2. **Read the system**: the tokens file/DESIGN.md, the shared components (Button, Card, Input, Modal),
   the palette report. A fix must reuse these. Do not create a second way to do the same thing.
3. **Baseline**: if there is no recent `ui-gates.md`, run `shoot.mjs` for the affected routes first,
   so there is a before. Run the repo's tests/typecheck/build and note any that already fail.
4. **Decision gate**: a change to the **palette, typography scale, spacing scale, layout of a main
   screen, or copy of a legal/medical/money message** needs the person's approval first. Show the
   proposal (values, contrast results, a before/after of one screen) and wait. Small consistency
   fixes inside the existing system do not need it.

## One finding at a time

1. **Find the cause**: use the finding's `file:line`, then search for every place with the same
   problem (the palette report lists offenders; `grep` the class or value). Fix the **cause**
   (a token, a shared component), not one instance. If the cause is a shared component, list its users.
2. **Make the smallest change in the system**:
   - Colours: only tokens. If a needed role has no token, add it once, with light and dark values,
     checked with `contrast.mjs` (text 4.5:1, large text and UI 3:1). Never paste a raw hex into a component.
   - Spacing, radius, type, shadow: pick the nearest existing step; add a step only if none fits.
   - Copy: keep the product's voice and language; say what happens; no invented facts.
   - Accessibility: real labels and roles (not `aria-hidden` workarounds), visible focus (a ring, not
     `outline: none` alone), 44 px targets (padding, not just bigger icons), keyboard operable, reduced motion.
   - Motion: transitions on named properties only, short (about 150 to 250 ms), one easing.
3. **Check it rendered**: re-run `shoot.mjs` for the affected routes (and the states in the finding).
   Open before and after screenshots side by side. Check **light and dark, 375 and 1440**, and the
   Bengali/long-text case if the product has other scripts. In no-vision mode, use gates and computed
   values, and ask the person to confirm the picture.
4. **Check nothing else moved**: for a shared component or token, capture 3 other screens that use
   it. Run the repo's tests, typecheck and build, compare with the baseline. Re-run
   `ui-inventory.mjs`: the related flag count should drop, and no new flag should appear.
5. **Record**: set the finding `status: fixed` and `fixed-in:` (files, after-screenshot path). Keep
   the before and after pictures in `.audit/ui/shots/`. If the person's flow allows commits, one
   finding per commit with its UXF id.

## Stop rules

- A fix that makes another screen look worse: revert it, then fix the cause properly (usually a shared
  component or token was involved). Do not patch the second screen separately.
- Three findings in a row that need a palette or token change: stop and propose the token system once,
  with the person's approval, then migrate in order of the biggest offenders.
- Anything you cannot verify (no browser, no login): say so, mark the finding `fixed` only with
  "not verified rendered" in `fixed-in`, and ask the person to look.

## Finish

Re-run `shoot.mjs` for all routes in the audit, then `ui-inventory.mjs`. Update `ui/report.md`
(verdict, what is fixed, what remains, what could not be verified). Tell the person the verdict
change in one sentence and where the before/after pictures are.
