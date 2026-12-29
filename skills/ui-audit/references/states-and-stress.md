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
