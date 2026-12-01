# Stack hints (deep profile, and whenever the inventory shows the stack)

Short, concrete things that bite in common stacks. Verify against the code; do not assume.

## TypeScript repos with no install
- Plain Node 22.7+ can run the repo's `.ts` with `--experimental-transform-types` plus the resolver
  in `.audit/probes/ts-register.mjs` (extensionless imports). Fails on tsconfig path aliases, JSX and
  npm packages: stub those. Use it for repro probes and to check what a function really returns.
- Older Node? `bun probe.mjs <repo>` runs `.ts` natively (same probe), or `npx tsx probe.mjs <repo>` when tsx
  is installed. Neither: build the probe from a copy of the function (say so in the finding).

## Firebase / Firestore
- Security rules cannot count documents, cannot call servers, and cannot enforce rate limits. Anything
  that needs those must go through a server that writes a marker the rule checks (`exists()`), or be
  capped differently. Every collection written directly from the client needs a "what stops a script
  with a valid login from creating a million of these" answer.
- `allow update` with no field checks lets the owner change any field (status, counters, ownership).
- Counter documents: client-raised counters need server or rule limits; "greater than before" is not a limit.
- Rules in the repo may differ from rules deployed. Mark as `needs-validation` what depends on deployment.
- Realtime listeners (`onSnapshot`) bill a read per changed document per listener; check listener scope,
  restarts and metadata-only changes. Offline persistence can replay writes late.
- Reads in security rules (`get`, `exists`) are billed too. Collection group queries need indexes and rules.
- Admin SDK or REST calls with a service account bypass rules completely: check what they accept from users.

## Cloudflare Workers / edge runtimes
- Limits: subrequests per invocation, CPU time, request body size, no Node-only APIs unless a compat flag is set.
- Rate-limit bindings only see requests that pass through the Worker, not direct database calls.
- Module-level state is shared between requests on the same isolate and lost on restart: not a database.
- Cron triggers run without a user: check they are idempotent and bounded.
- `waitUntil` work may be dropped; do not rely on it for must-happen writes.

## Serverless / REST APIs (any)
- Is auth verified on every route, including new and "internal" ones? Is the token's audience/issuer checked?
- Is the response status truthful (no 200 with an error body)? Are 4xx and 5xx handled by clients?
- Are request bodies validated and size-limited? Are webhooks signature-checked and replay-safe?

## React / PWA clients
- State derived in effects with missing dependencies, effects that fetch without cleanup (race: old
  response overwrites new), event listeners and timers not removed.
- Service worker caching old bundles after a deploy; stale API shape vs new server.
- Secrets in `VITE_*`/`NEXT_PUBLIC_*` variables ship to every user.
- `localStorage` used for anything that must be trusted (limits, roles, "tour finished", "bonus claimed").
  A user can edit it. Server must be the authority.
- Forms: double submit, disabled state while pending, errors shown near the field, input preserved on error.

## SQL databases
- Constraints (UNIQUE, FK, CHECK) as the real enforcement; "check then insert" races; transactions and
  isolation level; N+1 queries; missing indexes on filter columns; migrations that lock big tables.

## Payments, email, SMS, AI providers
- Idempotency keys on charges. Webhook arrives twice or out of order. Provider down: queue and retry
  with a limit, never lose or double-send. Cost per call vs per-user caps. Prompts built from user text
  (prompt injection, data leaking into the provider). Failure of the provider must not consume the
  user's allowance.

## Mobile / desktop apps
- Background/foreground transitions, permission denial, offline start, app update with old local data
  (migrations), deep links, clipboard and file access.
