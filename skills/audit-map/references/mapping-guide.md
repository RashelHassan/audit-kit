# Mapping guide

## Choosing workflows

Start from where the system is entered, and rank by what happens if it goes wrong.

| Source | How to find it | Example workflow |
|---|---|---|
| Screens / routes | inventory entry points, router files, menu components | "User finalises and prints a record" |
| API routes | `relations.candidates.md` HTTP table, route files | "Client asks the server to consume a unit of allowance" |
| Background jobs | crons, intervals, queue consumers, webhooks | "Nightly job disables expired accounts" |
| Money and limits | grep: price, quota, credit, balance, payment, limit, plan | "User buys a package and the balance changes" |
| Access | grep: auth, token, role, claim, permission, owner | "Invited user sets a password and gets access" |
| Data lifecycle | create / update / delete / import / export / restore | "Record is edited after it was finalised" |
| Offline / sync | outbox, queue, retry, service worker, cache | "Work done offline is uploaded later" |

Rank each: **impact** (money, health/safety, privacy, data loss, reputation) times **how many users**.
Trace the high ones first.

## Tracing a workflow

1. Find the trigger (click handler, route, cron entry). Write `repo path:line`.
2. Follow the call one hop at a time. At every hop write the next `path:line`. Cross a repo boundary
   only through a verified REL.
3. Note at each hop: what is **read**, what is **written**, what is **checked** (auth, validation,
   limits), what happens on **failure**.
4. Stop at the last durable write. Then ask the failure questions below.

### Failure questions (fill `failure-points`)

- What if the network drops between step N and step N+1? Is the first write undone, repeated, or left?
- What if the user double-clicks, or two tabs/devices do it at once?
- What if the same request is sent twice (client retry, server retry, replay)? Is it idempotent?
- What if the user is offline here? Where does the work wait, and what replays it?
- What if the downstream service is slow, down, or returns an error body with status 200?
- What if the input is empty, huge, in another script (for example Arabic or Devanagari digits), or has odd whitespace?
- What if the clock is wrong, or a day boundary passes mid-flow?
- What if the actor has an older version of the client?

## Writing invariants

First, diff every list in config against what the server enforces (steps, roles, required fields,
limits). Each missing item is already an invariant with a known bypass path. Also list every folder
that copies another repo's code (`vendor`, `*_api`, `copy`): decide with grep whether it is imported,
tested or deployed. If nothing references it, record it as a dead copy (it misleads greps and fixes).

Pattern: "**Whenever X, Y is always true**", testable by a command or probe.

Examples (generic):

- A record that counts against a limit exists only if the limit was decremented once for it.
- A balance never goes below zero, and never changes without a ledger entry.
- A user can read and write only their own records (and staff only within their scope).
- One person has at most one account (by each unique key: id number, email, phone).
- A finalised/issued document cannot change; a correction creates a new one.
- Every write that needs a server check is impossible to do without it (also directly against the database).
- A job that can be run twice has the same result as running it once.
- Data shown on screen equals data stored (no stale or optimistic value left after a failure).
- Secrets never appear in the client bundle, logs, or error messages.
- Every environment variable the code needs has a documented value and a safe behaviour when missing.

### Finding bypass-paths

For each invariant, search for every writer of the protected data:

```
grep -rn "<collection or table name>" <root> --include=*.ts --include=*.tsx --include=*.js --include=*.py --include=*.rules
```

(or `rg`). List each hit that **writes** (set, add, update, delete, insert, batch, transaction, REST
PATCH/POST to the database). For each: does it pass through the enforcement point? Direct client
writes to a database that has only security rules, admin scripts, imports, other repos, offline
replay and cron jobs are the usual bypasses. Rules cannot count documents or call servers: anything
that needs a count or an external check cannot be enforced by rules alone.

### Check column

Give a command that fails when the invariant is broken, even a crude one: a unit test, a script that
reads the database and counts, a `grep` that must return nothing. If none is possible yet, write
"manual: <steps>" and add `needs-validation` thinking to the finding.

## Ledger units

One row per place a bug could live and be covered in a single sitting (about 1 to 3 files, or one
workflow slice in one repo). Too big to cover in one session? Split it. Good units: "storage reserve
API (server)", "replay of offline work (client)", "sign-in and session checks (server)".
Rank risk: money/limits and access first, data loss second, everything else after.
