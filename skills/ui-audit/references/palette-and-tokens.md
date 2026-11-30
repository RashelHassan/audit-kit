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
