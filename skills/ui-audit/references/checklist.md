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
