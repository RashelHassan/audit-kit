# UI/UX audit playbook

Single-file version for agents without a "skills" feature. Paste or point your agent at this file, then say what to audit.

**Where the scripts are:** wherever you unzipped audit-kit, in `core/ui-scripts/` (below, `core/ui-scripts/` means that folder; the bug-hunt scripts are in `core/scripts`, the UI scripts in `core/ui-scripts`; `validate.mjs` is in `core/scripts`). Run them with `node`. `<kit>` = the audit-kit folder. In the text, "load the X skill" means: read the section called X below.

Follow ui-audit to audit. Follow ui-fix only after the person picks what to fix.



---

# SECTION: ui-audit


# UI/UX audit

An audit that only reads code misses what users see; one that only looks at pictures misses why it
is wrong. This skill does both, and it is honest about what it could not see.

`<skill>` = the folder containing this SKILL.md. `<repo>` = the app's repo. Run scripts with `node`
(18+). Output goes to `<repo>/.audit/ui/` (or `<root>/.audit/ui/` when it sits beside a bug-hunt audit); the scripts
add `.audit/` to the repo's local-only git exclude, so nothing leaks into commits. Say so if asked.
References: the "checklist" section of REFERENCE MATERIAL (what to check), the "palette-and-tokens" section of REFERENCE MATERIAL,
the "states-and-stress" section of REFERENCE MATERIAL, the "i18n-scripts" section of REFERENCE MATERIAL.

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
node core/ui-scripts/ui-inventory.mjs <repo> --out <repo>/.audit/ui
```

Read `ui-inventory.md`, especially **Top things to look at first** and the **Palette report**. Read the
repo's design tokens file and DESIGN.md if any. Then run:

```
node core/ui-scripts/contrast.mjs --css <path to the main css file with the tokens>
```

Write what you learned into `ui/state.md`: the brand colour, the token system (or its absence), the
biggest mismatches, and the 5 to 10 screens that matter most (from "Screens").

## Phase 2. Capture

Needs Playwright (`npm i -D playwright`, `npx playwright install chromium`; optional `npm i -D axe-core`).
If it cannot be installed, say so, stay in code-only mode, and mark findings `not-seen`.

```
node core/ui-scripts/shoot.mjs --base <url> --routes "/,/screen-a,/screen-b" --out <repo>/.audit/ui
```

Defaults: widths 375, 768, 1440; light and dark. Options: `--storage state.json` (a saved login),
`--actions actions.json` (states: empty, error, loading, filled; see the "states-and-stress" section of REFERENCE MATERIAL),
`--offline`, `--reduced-motion`, `--ignore <text>` (known noise such as blocked font hosts).
Apps without URL routes (tabs switched by state): use `--actions` with click steps to reach each screen.

**App cannot run** (no install, no network)? Stay code-only, but you can still get facts:
`node core/ui-scripts/tw-pairs.mjs <repo>/src --theme-css <main css> --out pairs.txt` resolves every
text-colour/background class pair to hex (Tailwind v4 palette plus the app's own `--color-*` tokens), then
`node core/ui-scripts/contrast.mjs --pairs pairs.txt` gives the ratios. It only pairs colours that sit in the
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

Go through the "checklist" section of REFERENCE MATERIAL for each screen that matters, using the screenshots, the gates
and the walk. For colour and consistency problems use the "palette-and-tokens" section of REFERENCE MATERIAL. For other
scripts and languages use the "i18n-scripts" section of REFERENCE MATERIAL.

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

Run `node core/scripts/validate.mjs <root>` if present (checks the findings format) and tell the
person where the report is, with the top 5 in your reply. Offer **ui-fix** for the ones they pick.


---

# SECTION: ui-fix


# UI fix

Turns `ui/findings.md` into shipped changes without making the UI less consistent. Every fix uses
the product's own tokens and components, is checked rendered, and is recorded.

`<skill>` = the folder containing this SKILL.md; `<repo>` = the app's repo. The audit's output is in
`<repo>/.audit/ui/` (`findings.md`, `ui-inventory.md`, `ui-gates.md`, `shots/`). The scripts of
**ui-audit** (`ui-inventory.mjs`, `shoot.mjs`, `contrast.mjs`) are copied into `core/ui-scripts/`.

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
   long-text case if the product has other scripts. In no-vision mode, use gates and computed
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


---

# REFERENCE MATERIAL


## checklist.md

# UI/UX checklist

Use it per screen that matters. A problem needs evidence (screenshot, gate output, or file:line).

| Area | Look for |
|---|---|
| **Purpose** | The screen does not say what it is. The main action is not obvious, or several actions compete. A first-time user cannot tell the next step. |
| **Hierarchy** | Everything has the same weight. Headings do not guide the eye. The key number/action is below the fold or out of thumb reach. Too many things emphasised at once. |
| **Layout and spacing** | Uneven margins, cramped or floating elements, misalignment, inconsistent gaps, horizontal scroll, content under notches/bars, cards of different heights in one row. |
| **Consistency** | Colours, fonts, radii, shadows, icon style, button styles, or components that do not follow the design system; several styles for one job (3 kinds of primary button). |
| **Colour** | Palette sprawl (several unrelated accents), shades that drift from the brand, meaning by colour alone, low contrast, harsh pure black/white, dark mode that is just an inversion. See `palette-and-tokens.md`. |
| **Typography** | Too many sizes/weights, tiny text (<12px), long lines (>75 characters), tight line height, ALL CAPS paragraphs, fonts not loaded (fallback flash). |
| **Copy** | Vague labels ("Submit"), jargon, buttons that do not say what happens, errors that blame the user or give no fix, inconsistent terms for one thing, mixed languages by accident, placeholders as labels. |
| **Feedback** | No visible response to a click/save, no loading indicator, success not confirmed, destructive action with no confirm or undo, toasts that vanish too fast to read. |
| **States** | Missing or poor loading, empty, error, offline, no-permission, partial-data, very-long-text and many-items states. Dead ends with no next step. See `states-and-stress.md`. |
| **Forms** | Labels missing or only placeholder, wrong input types/keyboards, no autofill, errors far from the field or only after submit, input lost on error, no inline validation for slow-to-fix fields, required fields unmarked. |
| **Navigation** | User cannot tell where they are, how to go back, or how to reach the main areas. Too many levels. Different names in menu and page title. |
| **Touch and input** | Targets under 44x44 px, controls too close, hover-only functions, drag-only functions, no visible focus ring, keyboard traps, tab order not matching reading order. |
| **Accessibility** | Contrast under 4.5:1 (3:1 large/UI), missing labels on icon buttons, images without alt, focus not visible or lost after dialogs, dialogs not trapping/returning focus, text that cannot be zoomed to 200%, motion with no reduced-motion option, headings out of order. |
| **Responsive** | Anything breaking at 375 px, 768 px, 1440 px, 200% zoom. Tables with no mobile treatment. Fixed heights clipping text. |
| **Motion** | Decorative loops, long durations (>300 ms for controls), `transition: all`, motion that blocks reading, no reduced-motion handling. |
| **Performance feel** | Layout jumps (CLS), slow first paint (LCP), spinner for fast things, no skeletons for slow lists, large images unoptimised. |
| **Generic look** | Default gradients and glow everywhere, identical card grids, icons in tinted squares, centred everything, emoji as icons, decoration that says nothing, invented stats and testimonials. |
| **Trust and safety** | For risky actions (money, medical, delete): clear confirmation of what will happen, who sees it, and how to undo; sensitive data not shown by accident (screenshots, shoulder-surfing, URLs). |

## Severity cheat sheet

- critical: core task impossible or data lost; main text unreadable.
- high: serious confusion; main text fails contrast; broken on phone; any hard gate failure.
- medium: noticeable inconsistency or friction.
- low: polish.

## Evidence rules

- Cite the screenshot file and the element or `file:line`.
- Computed facts beat opinions: "text #6E817A on #FFFFFF is 4.1:1" not "text is faint".
- If you did not see it rendered, the finding is `not-seen`.


## palette-and-tokens.md

# Palette and tokens

Most "this looks off" complaints are palette drift: shades chosen screen by screen instead of from
one system. `ui-inventory.mjs` measures it. Use this page to judge the numbers and to propose the fix.

## Reading the palette report

| Signal | What it usually means |
|---|---|
| Brand token is one hue, but code also uses several other hue families heavily | Colours picked from a default palette (for example Tailwind teal/emerald/indigo) instead of the brand scale |
| Same family as the brand, but via raw palette classes (`teal-600`) not tokens | Shades drift: it looks "almost" the brand colour and never exactly |
| Low token use (under about 40% of colour uses through tokens) | The design system exists on paper only; every screen can drift |
| Many dead tokens, many undeclared `var(--x)` | Tokens renamed or abandoned; fallbacks are being used silently |
| More than 3 non-neutral families in significant use | Palette sprawl. Only semantic colours (success, warning, danger, info) and one accent should join the brand hue |
| Big `neutral` share with several different grey families (slate + gray + zinc + stone) | Mixed greys look slightly different; pick one |

## What a healthy palette looks like

- **One brand hue** with a small scale (about 5 to 7 steps from very light to very dark).
- **Neutrals tinted toward the brand hue** (a green-tinted grey beside a green brand looks intentional; a cold blue-grey does not).
- **Four semantic colours** (success, warning, danger, info), each with a light background tint, a
  border, and a strong text version. Used only for meaning.
- **At most one extra accent**, used sparingly, if the brand needs one.
- **Surfaces**: page background, card, raised card, overlay; text roles: primary, secondary, muted,
  on-brand; borders: subtle, strong; focus ring.
- Every text/background pair passes 4.5:1 (3:1 for large text and UI parts). Muted text is the usual
  failure: check it on every surface it appears on.
- **Dark mode** is designed, not inverted: lower contrast extremes, desaturated brand tint, elevation
  shown by lighter surfaces, same semantic meaning.
- Components never contain raw colours; they reference roles (`text-muted`, `surface-card`).

## Proposing a fix

1. List the roles the UI needs and the tokens that exist for them.
2. For each off-brand use, name the role it plays (primary action? success? decoration?) and the token
   that should replace it. Decoration in a random hue usually becomes a neutral or a brand tint.
3. Propose the scale once (hex values, with contrast results from `contrast.mjs`). **Get the person's
   approval before changing the palette**: colour is a brand decision.
4. Migrate by file, biggest offenders first (the palette report lists them), with before/after
   screenshots. Re-run `ui-inventory.mjs`: the flags should drop.

## Common traps

- Replacing a Tailwind class with an arbitrary hex (`bg-[#145A4E]`) is not a fix; define the token.
- Tinted backgrounds in a semantic colour (green success banner) must still meet contrast for text.
- Charts need their own accessible categorical palette: do not reuse brand + semantic colours with
  different meanings.
- Gradients and glows are decoration; keep them out unless the brand is built on them.


## states-and-stress.md

# States and stress

Most real UI bugs live in states nobody designed. Capture each state that applies, at phone width
first. Use `shoot.mjs --actions actions.json` to reach them.

## State matrix (per important screen)

| State | How to reach it | What to check |
|---|---|---|
| First use / empty | New account or cleared data | Explains what this is and the single next step; not a blank grid |
| Loading | Slow network (throttle) or an action that waits | Skeleton or spinner appears fast; layout does not jump; can be cancelled if long |
| Filled / typical | Normal data | The reference look |
| Many items | 100+ rows, long lists | Pagination/virtualisation; scroll position kept; counts correct |
| Long content | Very long names and titles, long words in each script, no spaces | No clipping, overflow or overlap; wraps or truncates with a tooltip/full view |
| Error | Block the API, wrong input, 500 | Says what happened and how to fix it; input kept; retry works |
| Offline | `--offline`, or disable the network | Clear offline indicator; what still works is obvious; queued work visible; no false "saved" |
| Permission / expired session | Logged out, wrong role | Clear message and a way forward, not a blank screen |
| Partial failure | One of two requests fails | The screen shows what loaded and what did not |
| Success / done | After the main action | Confirmation, what happens next, an undo where possible |

## `actions.json` examples

```json
[
  { "name": "empty-state", "route": "/items", "width": 375, "scheme": "light",
    "steps": [ { "wait": 500 } ] },
  { "name": "form-error", "route": "/new", "width": 375, "scheme": "light",
    "steps": [ { "click": "text=Save" }, { "wait": 400 } ] },
  { "name": "long-name", "route": "/new", "width": 375, "scheme": "dark",
    "steps": [ { "fill": ["#name", "Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"] }, { "press": "Tab" } ] }
]
```

Steps: `click` (selector or `text=...`), `fill` ([selector, value]), `press` (key), `goto` (path), `wait` (ms).
For an app that switches screens with tabs, start at `/`, `click` the tab, then capture.

## Stress battery (run on the core task)

1. **Interrupted**: reload in the middle; press back; close and reopen. Is progress kept or clearly lost?
2. **Keyboard only**: complete the task with Tab, Shift+Tab, Enter, Space, Escape. Focus visible and logical? Dialogs trap focus and return it?
3. **Phone**: 375 px, then 320 px. Tap targets 44 px. Sticky bars not covering inputs when the keyboard opens.
4. **Zoom 200%** and increased text size: nothing clipped or overlapping.
5. **Slow network** (3G) and **offline**.
6. **Double action**: double click Save, submit twice. One result?
7. **Empty and extreme input**: empty submit; very long text; special characters; pasted text with line breaks.
8. **Heavy data**: a list of hundreds; sorting/filtering still fast?
9. **Roles**: the same screen as each role (owner, staff, read-only).
10. **Time**: data from different days/months; dates near midnight and month end.
11. **Reduced motion** (`--reduced-motion`) and **dark mode**.
12. **Two tabs/devices** at once: do they agree after a change?


## i18n-scripts.md

# Scripts, languages and direction

Applies when the UI shows more than Latin text: Bengali, Devanagari, Arabic, Persian, Urdu, CJK, and
when two scripts share a screen. Defaults tuned for English break these.

## Typography

- **Font**: a font that really contains the script (for example Noto Sans Bengali,
  Noto Sans Devanagari, Noto Naskh Arabic). A missing font silently falls back to a mismatched system font, or boxes.
  Check the font actually loaded (network tab or computed font in the screenshot).
- **Line height** needs more room: about 1.5 to 1.7 for body text in Bengali/Devanagari (vowel signs
  and conjuncts extend above and below). Tight headings clip marks. Test with real long words.
- **Size**: these scripts read smaller at the same px. Body 16px or more; avoid 12px.
- **No letter-spacing** and no `text-transform: uppercase` on scripts without case; letter-spacing
  breaks joined letters and conjuncts.
- **Bold and italic**: synthetic bold/italic looks bad; use a real weight or avoid italics.
- **Mixed scripts**: align baselines and sizes so English words do not look larger or lighter than
  the native text beside them.
- **Digits**: choose one numeral style (for example Arabic-Indic ٠-٩ or Latin 0-9) per context and be
  consistent; inputs must accept both and normalise before comparing or storing. Phone numbers,
  prices, dates and counters are the usual places that disagree.

## Layout

- **Truncation** (`truncate`, `text-ellipsis`, `white-space: nowrap`, fixed heights) cuts words
  mid-conjunct and hides meaning. Prefer wrapping; truncate only with a tooltip or expandable view.
- **Expansion**: translated text is often 20 to 40% longer than English. Buttons, tabs and table
  headers must grow or wrap.
- **Word breaking**: languages without spaces (CJK, Thai) need `word-break`/`line-break` rules.
- **Pluralisation, dates, numbers, currency**: use locale formatting (`Intl`), not string building.
- Hard-coded strings in components make every language drift. Count them in the inventory; strings
  should live in one translation source with keys.

## Direction (RTL)

- Use **logical** properties/utilities (`margin-inline-start`, `ps-`/`pe-`, `text-start`) instead of
  `left/right`. The inventory reports physical vs logical counts.
- Set `dir` and `lang` on the root (and on mixed-language fragments).
- Mirror directional icons (arrows, back, progress) but not logos, media controls, or numerals.
- Check that mixed English inside RTL text does not reorder punctuation.

## Input and forms

- Right keyboard: `inputmode="numeric"`, `type="tel"`, `type="email"`; allow the other script's digits.
- Names: do not force Latin-only validation; allow spaces, dots, hyphens, and native-script letters.
- Search: normalise (case, diacritics, digit style) so a query in one form finds the other.
- Sort order and `Intl.Collator` for the locale.

## Quick test list

1. Longest real label in each language on a 375 px screen.
2. A paragraph in each language: line height, clipping of top/bottom marks, font used.
3. Mixed-script line (name + English term + number).
4. Numbers typed in the other script into every numeric field.
5. Switch language mid-task: does state survive, and does the layout hold?
6. Print/PDF output: fonts embedded, conjuncts intact, page breaks sensible.
