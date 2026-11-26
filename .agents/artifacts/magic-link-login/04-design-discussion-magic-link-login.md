---
type: design-discussion
repos:
  - identifier: "przytrzask/suunto-coach"
    sha: e84be68ffcc9a451e4fde34e344b2cfdb9894f02
flow: design-discussion
status: resolved
---

# Design Discussion: Sign in with an email magic link

## Summary of the Request

Make the athlete a real user who signs in with an email magic link. Sessions live in a Cloudflare D1 database. The Suunto connection must not identify the user. Plans, kept conversations, and future plan edits hang off that user; plan editing itself is out of scope.

## Current State: one anonymous id per browser

- A visitor opens `/` and lands straight on the coach. No sign-in exists.
- The first request mints a random UUID into the HttpOnly `sc_athlete` cookie (400 days). That id is the athlete: it keys the Suunto connection, plans, and plan runs (`apps/api/src/backend.ts:47-93`).
- Clearing cookies or switching browsers makes a new, empty athlete. The old data is unreachable.
- `@rat-stack/auth` (better-auth `1.7.11`) exists but no app imports it. It has email and password plus rat-stack feedback leftovers.

## Desired End State: sign in first, then connect Suunto and chat

- A signed-out visitor sees one field: email, and **Email me a sign-in link**.
- They get the link, open it (on any device), and land on the coach signed in. First use creates the account.
- Signed in, the page shows their email and **Sign out**, then today's Suunto card and chat.
- The same account on a second browser sees the same plans and Suunto connection.
- Mockup: [mockup-sign-in.html](./mockup-sign-in.html)

```text
signed out ──email──► "Check your inbox" ──click link──► signed in ──► Connect Suunto / chat
                                                              │
                                                       Sign out ──► signed out
```

## Scope

In:

- Magic-link sign-in, sign-out, and session status, built on better-auth's `magicLink` plugin.
- Users and sessions in their own D1 database.
- `CurrentAthlete` comes from the session; the user id is the `AthleteId`.
- Email sending, send throttling, the signed-out page state, dev fakes, and tests.
- Switch password sign-in off (kept as a setting) and delete the feedback leftovers from `@rat-stack/auth`.
- Existing anonymous data is not migrated; staging starts fresh.

Out: other sign-in methods, account deletion, kept conversations, plan editing, a custom domain for the site itself.

## Proposed End State Architecture: the session replaces the cookie as the source of `CurrentAthlete`

Capabilities keep reading `CurrentAthlete`; only where it comes from changes. Nothing in `packages/core` learns about better-auth.

```diff
 handleBackend(request)
-  resolveAthlete                    sc_athlete cookie, mint if missing
+  resolveAthlete                    SignIn.athlete(headers)  (better-auth getSession → user.id)
+    no session → /rpc: SignedOut failure; /suunto/*: redirect to /
   Context.add(CurrentAthlete, athlete)
   route(request)
     /rpc                            coaching capabilities
+                                    + requestSignInLink, accountStatus (no athlete needed)
     GET  /suunto/connect …          unchanged
+    GET  /auth/verify               completeSignIn → better-auth verify, Set-Cookie, redirect /
+    POST /auth/sign-out             signOut → clear session, redirect /
-  remember(response)                Set-Cookie sc_athlete
```

```text
packages/core/src/coaching/
  sign-in.ts           SignIn port: requestLink(email, callbackUrl), athlete(headers), signOut(headers)
  contracts            requestSignInLink, accountStatus, completeSignIn, signOut
packages/auth/src/     better-auth + magicLink; implements SignIn; owns auth-d1; Mailer port + Cloudflare Email adapter
apps/api/src/          composes Auth layer, routes /auth/*, resolves CurrentAthlete from SignIn
apps/web/src/
  website.ts           runWorkerFirst += "/auth/*"
  client/coach/        Model.account = Checking | SignedOut | LinkSent | SignedIn{email}
  dev/fakes.ts         dev SignIn + dev Mailer (link shown in the dev log)
```

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as RpcBackend
    participant BA as better-auth (auth-d1)
    participant M as Mailer (Cloudflare Email)
    B->>A: RPC requestSignInLink {email}
    A->>BA: signInMagicLink
    BA->>M: send(email, url)
    A-->>B: LinkSent
    B->>A: GET /auth/verify?token
    A->>BA: verify (once, creates user on first use)
    A-->>B: Set-Cookie session; 302 /
    B->>A: RPC accountStatus / coaching calls
    A->>BA: getSession → user.id = AthleteId
```

This follows the Suunto connection pattern: RPC for calls that return data, plain HTTP routes for the two steps that must set or clear a cookie and redirect. Each route still wraps a capability, so no handler bypasses one (AGENTS.md project law).

## Design Questions

All settled; see below.

## Resolved Design Questions

### 1. Sign-in is required before Suunto and chat

Every `/rpc` coaching call and `/suunto/*` route needs a session; `sc_athlete` is retired as an identity. Chosen because one identity path keeps the `CurrentAthlete` boundary and isolation tests simple, and health data never sits under a losable cookie. Optional sign-in was set aside: it needs a permanent anonymous-to-account merge path for one known staging user.

### 2. Anonymous data is not carried over

Signing in creates a fresh account id; nothing is claimed or moved. Old anonymous `plans` rows and `suunto_connections` rows stay orphaned, and the athlete reconnects Suunto once. Chosen because staging data is test data. Claiming the cookie id needed a better-auth hook that only worked in the browser that opened the link; moving data needed a cross-database re-seal. Both were set aside as cost with no benefit.

### 3. Cloudflare Email Service sends the link

The `Mailer` port gets a Cloudflare adapter over the `send_email` binding (`Cloudflare.Email.SendEmail` and `Cloudflare.Email.SendingSubdomain`, declared in Alchemy). The $5 Workers Paid plan includes 3,000 emails a month and lets mail go to any address. No API key to manage. Resend was set aside: it adds a secret and a second vendor for the same result.

A sending domain is still required: `workers.dev` belongs to Cloudflare, so it cannot be a sending zone. Pending: the sending domain (see 3a).

### 3a. The sending domain is settled before deploy, not before the build

Build with the dev `Mailer`, which logs the link; local dev and tests need no domain. Before the first deploy that sends real links, a domain must be on Cloudflare DNS. Chosen domain: `trzasq.me`. Its nameservers are at home.pl, and its MX records point at Google, so mail for the domain runs through Google Workspace. Moving the nameservers to Cloudflare must re-create every existing record first, MX and Google verification included, or that mail stops. Buying a new domain through Cloudflare Registrar is the fallback. The outline must make the domain an explicit pre-deploy step, and the Alchemy `SendingSubdomain` must read the domain from config, not a literal.

### 4. Two limits throttle link requests: per IP and per email

- better-auth: `rateLimit: { enabled: true, storage: "database" }` in `auth-d1`, `advanced.ipAddress.ipAddressHeaders: ["cf-connecting-ip"]`, the plugin's 5 per 60 s per IP.
- A `Cloudflare.RateLimit` binding keyed on a hash of the lowercased email, about 3 per 60 s, checked before `Mailer.send`. Limits come from config, not literals.

Chosen as a starting point: it stops flooding one inbox and protects the 3,000-a-month email allowance for one binding. The IP-only limit was set aside because it leaves per-inbox floods open; Turnstile is deferred until abuse shows up.

### 5. Links last 15 minutes; sessions last 30 days

Sessions slide forward once a day of use. Both values are config in `.env.schema`, not literals. Chosen because a 5-minute link is tight across devices, and a weekly training app should not ask for sign-in every week. Links stay single use.

### 6. Auth tables live in their own `auth-d1`

`@rat-stack/auth` declares `Cloudflare.D1.Database("auth-d1")` and passes it to `CloudflareD1(...)`; `@alchemy.run/better-auth` migrates it at deploy. Follows ADR 0004 (each adapter owns its D1). Sharing `plans-d1` was set aside: two migration tools on one database for no saving that matters.

### 7. Passwords stay off but switchable; template leftovers go

- Keep `Auth`, `AuthService`, the D1 and memory layers; add `magicLink`.
- `emailAndPassword: { enabled: false }`: no password endpoint is live, and turning it on later is one line plus a form and its rate limit.
- Delete the feedback plugins, `feedback.ts`, `d1-auth.ts`, the password-based `rat_test_person` devtools capability, `CurrentPerson`, `PersonId`, and `CurrentPersonMiddleware`. Any future sign-in method still yields `CurrentAthlete` from the session.

Leaving passwords enabled was set aside: `/auth/sign-up/email` would be open with no form and no throttle, against the request's "no passwords to store".

## Patterns to Follow

**Capability behind an HTTP route** — `apps/api/src/backend.ts:95-160`. `/suunto/callback` calls `completeSuuntoConnection.handler` and redirects with `?suunto=<outcome>`. `GET /auth/verify` and `POST /auth/sign-out` follow the same shape with `?signin=<outcome>`. Tested in `apps/api/test/backend.test.ts` by driving `handleBackend` with fakes.

**Port in core, adapter in a package** — `SuuntoLink` in `packages/core`, implemented by `packages/suunto`. `SignIn` and `Mailer` follow it; `no-core-adapters` keeps better-auth out of core.

**Adapter owns its D1** — `packages/suunto/src/d1-vault.ts:29-36`:

```ts
const migrations =
  yield *
  Drizzle.Schema("suunto-d1-schema", { dialect: "sqlite", out, schema });
return yield * Cloudflare.D1.Database("suunto-d1", { migrations });
```

Auth declares `Cloudflare.D1.Database("auth-d1")` and passes it to `CloudflareD1(...)`; better-auth migrates it.

**Secrets through Config** — `Config.Redacted("SUUNTO_TOKEN_KEY")` in `packages/suunto/src/suunto-config.ts:19`, declared `@sensitive` in `.env.schema`, bound at plan time under `varlock run`. No new secret: Cloudflare Email is a binding, not a key.

**Model union for page state** — `Connection = Checking | Connected | Disconnected | Unreachable` in `apps/web/src/client/coach/model.ts:31-36`, set by the `suuntoStatus` Command at `init`. `Account` mirrors it, fetched by an `accountStatus` Command; the Suunto card renders only when `SignedIn`.

**Tests**

- Isolation: extend `packages/core/test/coaching/coaching.test.ts` style; add a model test over generated sign-in, sign-out, and request sequences in `apps/api/test/` with `Auth.memoryLayer` and a recording `Mailer`.
- Auth: `packages/auth/test/auth.test.ts` already drives `auth.fetch` on the memory layer; switch it to magic link.
- Web: scene tests for each `Account` state; `production-bundle.test.ts` gains the dev mailer marker; e2e signs in by reading the link from the dev mailer (one worker, shared dev backend).
