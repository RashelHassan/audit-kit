# Bug classes

Apply every class to the unit. Starred (*) classes are the quick profile. "Look for" lines are
search starters, not proof. Use `grep` or `rg`.

## 1. Authorization and ownership *
- Who may call this? Is that checked on the **server/database**, not only in the UI?
- Can a user pass another user's id and get or change their data (IDOR)?
- Does every alternate path (admin route, import, batch, offline replay, other repo) check the same thing?
- Look for: handlers that read an id from the request body or URL and use it without comparing to the caller; database rules with `allow ... if true` or only `isSignedIn()`.
- **Client-only gate**: a rule the UI enforces (steps done, forced password change, "tour finished", plan limits) but the endpoint behind it never checks. Call the endpoint directly in your head: what stops it?
- **List diff**: when a config/array lists N requirements (milestones, roles, required fields), find the server code that enforces them and compare the two lists item by item. A missing item is a bug candidate (found 3 of 5 missing in a real trial).
- **Comment or name says verified, code does not**: functions named `verify*`, `check*`, `recompute*` or docs saying "on the server" must be read line by line; a lookup that only proves the user exists is a stub. Prove it by running the function with a fake that should fail.

## 2. Money, quota and limits *
- Is every limit enforced where it cannot be bypassed (server, or a rule that needs a server-written marker)?
- Is each decrement/charge **idempotent** (same request twice changes the balance once)?
- Can the balance go negative, or a refund exceed the charge? Is there a ledger entry for every change?
- What if the charge succeeds and the thing it paid for fails, or the reverse?
- Look for: `balance`, `quota`, `credit`, `price`, `amount`, `units`, `decrement`, `increment`, read-then-write without a transaction.

## 3. Data integrity *
- Is a multi-step write atomic (transaction/batch), or can it stop halfway?
- Uniqueness: enforced by the database/key, or only by "check then insert" (race)?
- Can records be orphaned (parent deleted, child kept) or duplicated (retry creates twice)?
- Are ids generated safely (collisions, predictable, user-controlled)?
- Look for: two sequential writes with an `await` between them; `exists()` followed by `set()`.

## 4. Concurrency and races *
- Two tabs, two devices, a double click, a retry: what happens to read-modify-write code?
- Is there a lock, version number, or transaction? Are listeners/timers cleaned up on unmount?
- Look for: `get()` then `set()` on the same key; module-level mutable state in a server; `setInterval` without clear.

## 5. Offline, sync and caching *
- What is queued while offline, in what order, and what replays it? Is replay idempotent?
- Conflict: two devices edit the same record. Who wins? Is anything silently lost?
- Can a replayed action now violate a rule that changed meanwhile (limit used up, account disabled)?
- Stale cache: is a cached value used after it should have expired or been invalidated?
- Look for: `outbox`, `queue`, `sync`, `IndexedDB`, `localStorage`, `service worker`, `cache`, `lastModified`, timestamps used for ordering.

## 6. Error handling and failure paths *
- Are errors swallowed (`catch {}`), logged and ignored, or turned into success?
- Is a non-2xx response, a timeout, or an error body with status 200 handled?
- Do retries have a limit and backoff? Can a failure loop forever or hammer a service?
- Does the user see a false success, or a stuck spinner, after a failure?
- Look for: empty `catch`, `.catch(() => {})`, `fetch` without checking `res.ok`, `await` missing on a promise.

## 7. Input validation and parsing
- Phone, email, id numbers: normalised before comparing (spaces, hyphens, `+88`, case, Unicode digits like Bengali ০-৯)?
- Numbers: decimals, rounding, negative, NaN, huge values, units (minutes vs seconds, paisa vs taka)?
- Strings: empty, whitespace-only, very long, special characters, other scripts, emoji.
- Is validation on the server too? Same rules in both places (copy drift)?
- Look for: `parseInt` without radix or NaN check, `Number(x)` on user text, regex on names or numbers.

## 8. Time and dates
- Time zone: stored in UTC, displayed local? "Today" computed in which zone? Day boundaries, month ends, DST?
- Expiry/validity maths: off-by-one day, inclusive vs exclusive, months with different lengths.
- Client clock vs server clock: which one decides?
- Look for: `new Date()`, `Date.now()`, `getDate`, `toISOString().slice(0,10)`, `setMonth`, hard-coded offsets.

## 9. State machines and ordering
- What are the states (draft, final, cancelled, expired...)? Which transitions are legal? Are illegal ones blocked on the server?
- Can a step be skipped, repeated, or run out of order by calling the API directly?
- Look for: `status`/`state` fields assigned in several places; booleans that can disagree (`isDone` and `status`).
- A transition handler (`activate`, `approve`, `claim`) that never reads the current state: it works from any state, so earlier steps can be skipped.
- Expiry or cleanup jobs that select one state only: moving the record to another state silently escapes them.

## 10. Cross-repo contract drift *
- Do two repos hold their own copy of the same type, constant, rule, or code? Do the copies differ?
- Does a change in the provider's response or error codes break the consumer?
- Are env var names, collection names, route paths and enum values identical on both ends?
- Look for: `DUP` and `DUP-DRIFT` rows in `relations.candidates.md`; hand-copied interfaces; string literals for the same concept in two repos.

## 11. Configuration, secrets and environments
- Hard-coded values that should be config (limits, prices, URLs, model names)? Config read at the wrong time?
- Unsafe defaults when a variable is missing (fail open)? Differences between dev, test and production?
- Secrets in the repo, the client bundle, logs, error messages, or screenshots?
- Look for: `process.env.`/`import.meta.env.` with a fallback string, `VITE_`/`NEXT_PUBLIC_` names holding secrets, `.env` files committed, `console.log(` of objects with tokens.

## 12. Cost and performance *
- Unbounded reads/writes: loops over all documents, polling, listeners that re-read everything, N+1 queries, missing `limit`/pagination?
- Is there a cap per user/day on anything a user (or script) can create or trigger?
- Can a valid user, by script, run up a bill (writes, AI calls, emails, storage)?
- Platform limits: request count, subrequests per call, CPU time, document size, batch size.
- Look for: `onSnapshot`/listeners on large collections, `setInterval` with network calls, `getDocs` without `limit`, `Promise.all` over unbounded lists.

## 13. Security surface
- Injection (SQL/NoSQL/command), XSS (`dangerouslySetInnerHTML`, `innerHTML`), SSRF (fetching a user URL), open redirects, CORS `*` with credentials, missing CSRF protection.
- Rate limiting on login, registration, password reset, expensive endpoints?
- Do error messages reveal internals or whether an account exists?
- Look for: string-built queries, `eval`, `new Function`, `fetch(userInput)`, `Access-Control-Allow-Origin`.

## 14. Privacy and sensitive data
- Where is personal/sensitive data stored, logged, cached, sent to third parties (analytics, AI providers, email)?
- Is it minimised, access-controlled, and deletable? Does an export or backup leak it?
- Look for: logs of request bodies, third-party SDK calls with user objects, data in URLs.

## 15. Observability and recovery
- If this fails in production, will anyone know (logs, alerts)? Can an operator tell which request failed and why?
- Are migrations/backfills re-runnable? Is there a way back (rollback, backup, soft delete)?

## 16. Tests and build
- Do the tests for this unit actually fail when the code is wrong (assertions present, no over-mocking of the thing under test)?
- Skipped/`only` tests, snapshot tests that approve anything, flaky timing, tests that depend on the date.
- Does CI run them? Is there a gap between what the tests cover and the invariants?

## 17. Dependencies and platform
- Deprecated or unpinned dependencies, known-vulnerable versions, duplicated libraries, APIs removed in the next major version.
- Runtime differences (Node versions, browser support, edge runtime lacks a Node API).

## 18. UI shows the truth
- Is the screen's value derived from stored data, or from a local copy that can go stale?
- Optimistic updates: rolled back on failure? Loading, empty and error states present and correct?
- Counters, totals and badges: computed the same way everywhere (UI vs server vs report)?
