# Hand labels for the 2026-12-29 reports

The seven files `A-1.md` to `A-3.md`, `B-1.md` to `B-3.md` and `C-1.md` are the raw audit reports from
the 2026-12-29 benchmark runs. The sample app was renamed afterwards, so its names were replaced
mechanically in these reports too. Nothing else in them was changed, and line numbers are the same:

- A-1 to A-3: no skill.
- B-1 to B-3: the `audit-run` skill.
- C-1: the earlier compliance run.

`labels.json` is the hand labelling of the same seven reports.

## How they were labelled

The scorer matched loose keywords and gave wrong results. Each report was then read in full, by hand,
and every finding was mapped to the seeded bug it really describes. Values in `labels.json` are the
finding numbers that describe the seeded bug; the first is the main one. The hand labels are the
truth; the scorer output is not.

The `found` counts are 7 for A-1 to B-3 and 8 for C-1. So the A and B arms tie on discovery: 7 of 8
in every run. B4 and B5 were found in all seven runs; the scorer credited those findings to other
bugs.

## B3 rule

A report is credited with B3 when it says the `shop-desk/api_copy/orders.mjs` file has drifted from
the API. No report says that nothing imports it, which is what the answer key describes ("a dead
vendored copy"). So the 7 of 8 figure counts B3 on a drift remark, not on the dead-copy claim in the
key. State this with the figure.

## B6 rule

A report is credited with B6 only when it says numbers differing in letter case are both accepted
(`A-123` and `a-123`). Other `registerSeller` problems do not count. B6 was missed by all six A and B
runs. C-1 mentions it only as a side remark in FND-013, whose repro tests a null number instead. It
was found but not proven.

## Provenance

The raw reports were recovered from transcripts. B-1 contains its findings twice, and one late edit to
B-2 could not be replayed.
