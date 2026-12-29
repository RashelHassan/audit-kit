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
