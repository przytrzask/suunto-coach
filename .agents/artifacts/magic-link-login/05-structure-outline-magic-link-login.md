---
type: structure-outline
repos:
  - identifier: "przytrzask/suunto-coach"
    sha: e84be68ffcc9a451e4fde34e344b2cfdb9894f02
flow: design-discussion
---

# Outline: Sign in with an email magic link

Build bottom-up across the real boundaries: first the auth package works on its own, then core learns the sign-in capabilities, then the backend gets its `CurrentAthlete` from the session, then the page. The domain and the deploy come last. Every phase before that runs with memory adapters and the dev mailer, so no phase waits on a domain.

## Desired End State

A signed-out visitor enters an email and gets a single-use link that works for 15 minutes. Opening it signs them in for 30 days, sliding. The better-auth user id is the `AthleteId`, so plans and the Suunto connection follow the account across browsers. Coaching calls and `/suunto/*` refuse requests without a session. `sc_athlete` is gone. Links are limited per IP and per email. Mail goes through Cloudflare Email Service from a domain on Cloudflare DNS.

## Implementation Overview

- [x] ✅ Phase 1: The auth package signs a person in by magic link, in memory
- [x] ✅ Phase 2: Core exposes sign-in as capabilities behind a `SignIn` port
- [x] ✅ Phase 3: The backend gets `CurrentAthlete` from the session
- [x] ✅ Phase 4: The page signs in, shows the account, and signs out
- [x] ✅ Phase 5: Staging sends real links from a Cloudflare domain

## ✅ Phase 1: The auth package signs a person in by magic link, in memory

`@rat-stack/auth` becomes a magic-link cartridge that a test can drive end to end: request a link, read it from a recording mailer, verify it, and get a session. Everything later depends on this.

### Change Outline

```diff
 packages/auth/src/
   auth.ts                  Auth.layer (auth-d1), Auth.memoryLayer
   auth-options.ts          magicLink, emailAndPassword: { enabled: false }, rateLimit, session, ipAddressHeaders
   auth-service.ts
+  auth-database.ts         Cloudflare.D1.Database("auth-d1")  (ADR 0004)
+  sign-in-config.ts        Config: SIGN_IN_LINK_MINUTES, SESSION_DAYS, SIGN_IN_EMAIL_LIMIT, SIGN_IN_SENDER
+  mailer.ts                Mailer port + MailerUnavailable
+  recording-mailer.ts      memory Mailer for tests: keeps sent links
+  email-throttle.ts        EmailThrottle port: allow(emailHash) → boolean; memory layer
-  d1-auth.ts               feedback Worker variant
-  feedback.ts, feedback-plugin.ts
-  devtools.ts              rat_test_person (password based)
-  current-person.ts, current-person-middleware.ts, unauthenticated.ts, test-person-unavailable.ts
```

The options, all values from `sign-in-config.ts`:

```ts
{
  basePath: "/auth",
  emailAndPassword: { enabled: false },
  session: { expiresIn: days(SESSION_DAYS), updateAge: days(1) },
  rateLimit: { enabled: true, storage: "database" },
  advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  plugins: [magicLink({ expiresIn: minutes(SIGN_IN_LINK_MINUTES), storeToken: "hashed", sendMagicLink })],
}
```

`sendMagicLink` runs as a better-auth Promise callback. It runs the `Mailer` Effect with the context captured when the layer is built, the same way `@alchemy.run/better-auth` runs `SecondaryStorage` (`BetterAuth.ts`, `runPromiseWith(context)`). The per-email check sits before the send: hash the lowercased email, call `EmailThrottle.allow`, and fail with a typed `SignInThrottled` when it returns false.

`PersonId` stays in `@rat-stack/database`, because its own store and tests use it. Auth just stops importing it.

`package.json` loses the `./d1`, `./feedback`, and `./devtools` exports and drops `pg`, `kysely`, and `@rat-stack/devtools` if nothing still needs them. Removing pins needs no sign-off; adding one would.

Tests in `packages/auth/test/`:

- Rewrite `auth.test.ts`. Request a link, read it from `RecordingMailer`, `GET` it through `auth.fetch`, and assert a session cookie that `getSession` resolves to a user with that email. A second `GET` of the same link redirects with `INVALID_TOKEN`.
- `POST /auth/sign-up/email` returns 404 or a disabled-endpoint error. This proves passwords are off.
- With the throttle at 3, a property over the request count `n` for one email: exactly `min(n, 3)` mails are recorded.
- Delete `devtools.test.ts` and `feedback.test.ts`.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/auth test` passes.
- [x] `pnpm turbo run check test build`: no app imports the deleted exports.
- [x] Plant a bug by skipping the throttle; the property test fails.

## ✅ Phase 2: Core exposes sign-in as capabilities behind a `SignIn` port

Core gets the account vocabulary without knowing about better-auth (`no-core-adapters`). The auth package implements the port.

### Change Outline

```text
packages/core/src/coaching/
  sign-in.ts               SignIn port
  account.ts               CurrentAccount: Option<{ athlete: AthleteId, email: Email }>
  sign-in-errors.ts        SignInThrottled, SignInUnavailable, SignInLinkInvalid
  sign-in-capabilities.ts  requestSignInLink, accountStatus, completeSignIn, signOut
packages/core/src/contracts.ts
  accountContracts = [requestSignInLinkContract, accountStatusContract]   ← RPC, works signed out
  completeSignIn, signOut                                                  ← HTTP routes only, like completeSuuntoConnection
packages/auth/src/sign-in-layer.ts   SignIn implemented over Auth.api
```

The port is a `Context.Service`, following `SuuntoLink`:

```ts
class SignIn extends Context.Service<
  SignIn,
  {
    requestLink(
      email: Email,
      callbackUrl: string
    ): Effect<void, SignInThrottled | SignInUnavailable>;
    session(
      headers: Headers
    ): Effect<Option<{ athlete: AthleteId; email: Email }>, SignInUnavailable>;
    complete(
      token: string,
      headers: Headers
    ): Effect<SessionCookies, SignInLinkInvalid | SignInUnavailable>;
    signOut(headers: Headers): Effect<SessionCookies, SignInUnavailable>;
  }
>()("@rat-stack/core/SignIn") {}
```

| Contract | Input | Output | Failure |
| --- | --- | --- | --- |
| `requestSignInLink` | `{ email }` (trimmed, lowercased, `isEmail`-style check) | `{ sent: true }` | `SignInThrottled`, `SignInUnavailable` |
| `accountStatus` | `{}` | `SignedOut` or `SignedIn { email }` | never |
| `completeSignIn` | `{ token }` | `{ signedIn: true }` | `SignInLinkInvalid`, `SignInThrottled`, `SignInUnavailable` |
| `signOut` | `{}` | `{ signedIn: false }` | `SignInUnavailable` |

`requestSignInLink` replies `{ sent: true, expiresInMinutes }` for every valid email, known or not, so the reply never tells anyone whether an address has an account. The `SignIn` port returns better-auth's `Set-Cookie` values as `Redacted` strings. `completeSignIn` and `signOut` hand them to a per-request `SessionCookieJar` and never return them, so no projection, devtools recording, or log can carry a session cookie (Open Question 1).

Tests in `packages/core/test/coaching/`:

- `sign-in.test.ts` uses a memory `SignIn`. `accountStatus` reflects `CurrentAccount`, and every `requestSignInLink` failure keeps its tag.
- Isolation stays as it is: `coaching.test.ts` still drives capabilities with `CurrentAthlete`.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/core test` and `pnpm --filter @rat-stack/auth test` pass.
- [x] `pnpm check`: the lint rule `no-core-adapters` stays green, and the fence-message grammar holds for the new error messages.

### Implementation Notes (Phases 1–2)

- better-auth applies its per-IP limit only inside its HTTP handler; `auth.api.*` calls skip it. `signInLayer` (`packages/auth/src/sign-in-layer.ts`) therefore sends every request through `auth.fetch`, forwarding `cf-connecting-ip`, `cookie`, and the browser's `origin`.
- The emailed link is built from `metadata.verifyUrl` plus the token, so it points at our `/auth/verify`, not better-auth's own path. Over the email limit, `sendMagicLink` throws a better-auth `TOO_MANY_REQUESTS` error, and the adapter maps 429 to `SignInThrottled`.
- `trustedOrigins` returns the request's own origin, so a cross-site `Origin` still fails better-auth's check.
- Request headers reach capabilities through a core `SignInCaller` service (`{ headers, origin }`), which the backend provides per request beside `CurrentAccount`.
- `completeSignIn` can also fail with `SignInThrottled`, because verify is rate-limited too.
- `authOptionsFor` replaced `makeAuthOptions` (lint: `no-service-constructor-imports`). `@rat-stack/auth` now depends on `@rat-stack/core` and on the already-pinned `@alchemy.run/cloudflare`; it dropped `@rat-stack/database`, `@rat-stack/devtools`, `pg`, and `@types/pg`.

## ✅ Phase 3: The backend gets `CurrentAthlete` from the session

The deployed Worker composes the auth package. Coaching needs a session, and the anonymous cookie is removed.

### Change Outline

```diff
 handleBackend(request)
-  resolveAthlete (sc_athlete, mint)
+  account = SignIn.session(request.headers)            → CurrentAccount
   route(request)
+    /rpc/account            accountContracts                       always
-    /rpc, /rpc/*            coaching capabilities
+    /rpc, /rpc/*            signed in → coaching with CurrentAthlete; signed out → 401
+    GET  /auth/verify       completeSignIn → Set-Cookie, 302 /?signin=signed-in | expired
+    POST /auth/sign-out     signOut → Set-Cookie (cleared), 302 /?signin=signed-out
+    /auth/*  (other)        404; better-auth's own routes are not exposed
     GET  /suunto/connect    signed out → 302 /
     GET  /suunto/callback   signed out → 302 /
     POST /suunto/disconnect signed out → 302 /
-  remember (Set-Cookie sc_athlete)
```

`/rpc/account` has to match before the `/rpc/*` prefix. The per-request log annotation keeps the 12-character athlete digest when the request is signed in and records `athlete: none` otherwise.

```diff
 apps/api/src/rpc-worker.ts
   backendLayer
+    signInLayer (packages/auth) ← Auth.layer ← auth-d1
+    cloudflareMailerLayer       ← Cloudflare.Email.Send(SignInEmail)
+    cloudflareEmailThrottle     ← Cloudflare.RateLimit("SIGN_IN_EMAIL", { simple: { limit, period: 60 } })
 .env.schema
+  SIGN_IN_LINK_MINUTES=15  SESSION_DAYS=30  SIGN_IN_EMAIL_LIMIT=3  SIGN_IN_SENDER=   (all @sensitive=false)
```

The Cloudflare mailer and throttle adapters live in `packages/auth/src/cloudflare/`. `SIGN_IN_SENDER` stays empty until Phase 5. While it is empty, the Worker fails at init with a fence-shaped message (`<what>. <why>. Fix: <step>`) instead of failing quietly at send time.

Tests in `apps/api/test/backend.test.ts`, on `Auth.memoryLayer`, `RecordingMailer`, the memory throttle, and the fake Suunto:

- A **model test** over generated command sequences: request a link, verify it, sign out, call coaching, connect Suunto, across two emails and two cookie jars. The model tracks which jar is signed in as which athlete. Invariants: signed-out coaching returns 401, signed-out `/suunto/*` redirects, a signed-in jar only ever sees its own athlete's plans and connection, and the same email in two jars sees the same athlete.
- Examples at the seams: an expired or reused link redirects to `?signin=expired`, and no response sets `sc_athlete`.
- Delete the tests that mint `sc_athlete`. Rewrite "coachTurn acts as the cookie's athlete" to act as the session's athlete.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/api test` passes.
- [x] Plant a bug: drop the 401 branch. The model test fails.
- [x] `pnpm env:check` passes after the `.env.schema` edits.
- [x] `pnpm turbo run check test build`.

#### Manual Verification

- [x] Deferred to Phase 5, because it needs `SIGN_IN_SENDER` and the Cloudflare login: `pnpm infra:plan` shows `auth-d1`, the better-auth migration Action, and the two bindings, with nothing replaced or deleted.

### Implementation Notes (Phase 3)

- `RpcClient` posts to `/rpc/account/` with a trailing slash, so the backend matches both forms.
- A signed-out coaching call gets a plain-text 401. The browser's `RpcClient` reports it as an `RpcClientError` ("Error decoding HTTP response"), not as a status, which answers Open Question 2. Phase 4 maps any `RpcClientError` on a coaching call to a fresh `LoadAccount`; that call reports `SignedOut` when the session is gone.
- A failed session lookup is logged and treated as signed out.
- `apps/infra/test/provider-coverage.test.ts` compiles the whole Stack offline. It now passes `SIGN_IN_SENDER`, and it confirms every new resource type (`auth-d1`, the better-auth migration, the email and rate-limit bindings) has a provider.
- `SIGN_IN_EMAIL_LIMIT_NAMESPACE` is `4201`, the Cloudflare rate-limit namespace id.

## ✅ Phase 4: The page signs in, shows the account, and signs out

The Foldkit page gains the states from [mockup-sign-in.html](./mockup-sign-in.html). Local dev runs the real better-auth on memory, with a dev mailer that logs the link.

### Change Outline

```diff
 apps/web/src/client/coach/
   model.ts
+    Account = Checking | SignedOut { email, notice } | LinkSent { email } | SignedIn { email }
+    Model.account
+  account-client.ts         RpcClient over toRpcGroup(accountContracts) at /rpc/account
   command.ts
+    LoadAccount, RequestSignInLink
     LoadStatus, LoadPlans …  run only after LoadedAccount(SignedIn)
   message.ts / update.ts
+    TypedEmail, SubmittedEmail, LoadedAccount, SentLink, RefusedLink, ClickedUseDifferentEmail
 apps/web/src/features/coach/
+  account-view.ts          sign-in form, "Check your inbox", "Signed in as …" + Sign out (form POST)
   view.ts                  Suunto card and chat render only when SignedIn
   copy.ts                  sign-in strings, ?signin= notices
 apps/web/src/entry.server.ts   backendPrefixes += "/auth/"; flags read ?signin=
 apps/web/src/website.ts        runWorkerFirst += "/auth/*"
 apps/web/src/dev/
   backend.ts               SignIn from Auth.memoryLayer; CurrentAthlete from the session, not "dev-athlete"
+  dev-mailer.ts            logs "Development sign-in link: …", keeps the last link per email
+                           GET /dev/sign-in-link?email=  (dev routes only, for e2e)
 apps/web/test/production-bundle.test.ts
+  forbidden += "Development sign-in link", "/dev/sign-in-link"
```

When `init` first sends `LoadAccount`, the Model is `Checking`. A coaching call that gets a 401 later, for example after the session expires, sets the Model back to `SignedOut`. Sign out stays a plain form POST, like Disconnect, so the browser follows the redirect and the cookie change without client code.

The dev snapshot of real Suunto workouts (`.dev-data/suunto-history.json`) still serves any signed-in dev athlete.

Tests:

- `apps/web/test/account.scene.test.ts` checks every `Account` state and the `?signin=expired` notice. Changing the email returns to `SignedOut` with the email pre-filled.
- Update `coach.scene.test.ts` and `coach-chat.scene.test.ts` to start from `SignedIn`.
- New `apps/web/e2e/sign-in.e2e.ts`: submit an email, read the link from `/dev/sign-in-link`, open it, see "Signed in as", sign out, and see the form. Update `suunto-connection.e2e.ts` and `coach-chat.e2e.ts` to sign in first through a shared helper.

### Validation

#### Automated Verification

- [x] `pnpm --filter @rat-stack/web test` (scene tests and the production bundle test).
- [x] `pnpm --filter @rat-stack/web test:e2e` with `ANTHROPIC_API_KEY` set (one worker).
- [x] `pnpm turbo run check test build`.

#### Manual Verification

- [x] `pnpm dev`: sign in with the logged link, connect the dev Suunto, chat, then sign out. Compare each state with the mockup.
- [x] Keyboard only: the email field, the submit button, and Sign out all show the pink focus ring. Confirmed by keyboard and mouse.

### Implementation Notes (Phase 4)

- The dev backend now runs the real `handleBackend` from `@rat-stack/api/backend` instead of its own router. Sessions, 401s, and `/suunto/*` redirects behave as in the Worker. Dev keeps better-auth on memory, a logging dev mailer, a dev `SuuntoLink` that skips Suunto's OAuth, and the shared `DevSuunto` connected flag. The fixed `dev-athlete` is gone.
- `requestSignInLink` returns `expiresInMinutes`, so "Check your inbox" shows the configured lifetime instead of a hardcoded 15.
- The Vite dev middleware used to merge several `Set-Cookie` headers into one. It now writes each cookie separately, and it ignores requests the browser aborted while Vite reloaded dependencies.
- The chat scene tests submit `form:not([action])`, because the signed-in page now also has the sign-out form.
- e2e reads the link by opening `/dev/sign-in-link` in the browser, and each test signs in with its own email.
- Follow-up: better-auth logs "Base URL is not set" on every request. Our flow never uses better-auth's own redirects, so nothing breaks, but staging logs will be noisy. A dynamic `baseURL` with `allowedHosts` would silence it once the domain is known (Phase 5).

## ✅ Phase 5: Staging sends real links from a Cloudflare domain

This phase is owner work plus one deploy. Nothing in it blocks Phases 1 to 4.

### Change Outline

```text
owner (outside the repo)
  1. Workers Paid on the Cloudflare account
  2. trzasq.me DNS → Cloudflare: nameservers move from home.pl; copy the Google Workspace MX and verification records first
apps/infra / packages/auth
  3. Cloudflare.Email.SendingSubdomain({ zoneId, name: "mail.<domain>" })  ← both from config, no literals
  4. .env.local: SIGN_IN_SENDER="Suunto Coach <login@mail.<domain>>", zone id
deploy (skills/ship/references/project.md)
  5. pnpm infra:plan → only additions; then deploy --stage prod under varlock run; pnpm site:smoke
```

Signing in on staging asks the existing staging athlete to reconnect Suunto, as the design decided.

### Validation

#### Automated Verification

- [x] `pnpm infra:plan` lists only added resources.
- [x] `pnpm turbo run check test build` before the deploy.

#### Manual Verification

- [x] On staging, request a link to your own address. The mail arrives from the sending domain and does not land in spam. Open it on your phone, and you're signed in.
- [x] The link works once and fails after 15 minutes. A fourth request within a minute for the same email is refused. Confirmed on staging: a reused link reports it expired, and repeated requests show the throttle message. The 15-minute expiry itself was not tested: `SIGN_IN_LINK_MINUTES` is passed to better-auth's `expiresIn`, and the expiry is better-auth's own behavior.
- [x] Signed out, `/suunto/connect` redirects to `/`.

### Implementation Notes (Phase 5)

- The Alchemy Cloudflare login lacked `email-sending.read` and `email-sending.write`, so the plan failed with `Forbidden: Authentication error`. Adding them through `pnpm --filter @rat-stack/infra exec alchemy profile edit` fixed the plan.
- The first deploy took the backend down. The rate-limit binding was named `SIGN_IN_EMAIL_LIMIT`, the same as the setting. Alchemy reads settings from the Worker env by name at runtime, so the setting resolved to the binding and the Worker failed to start. The Alchemy bridge surfaced this only as "[object Object]". The binding is now `SIGN_IN_EMAIL_THROTTLE`. `packages/auth/test/binding-names.test.ts` fails if a binding name matches any `.env.schema` setting.
- `rpc-worker.ts` logs the full cause when the Worker fails to start or a request dies outside its routes. Without that log, Cloudflare showed only "[object Object]".
- `SignInSendingDomain` moved from the Worker's startup into the Stack (`apps/infra/alchemy.run.ts`). It is account infrastructure, and the Worker never uses it at runtime. `SIGN_IN_EMAIL_ZONE_ID` is now read only at plan time.

## Open Questions

1. ~~How session cookies leave a capability.~~ Settled by the owner after Phase 4: option B. `Schema.Redacted` hides values from logs but JSON-encodes them in plain text, so cookies in a contract output would leak the moment that capability was projected or recorded. A per-request `SessionCookieJar` (`packages/core/src/coaching/session-cookie-jar.ts`) now takes them: the capabilities write to it, and `settingCookies` in `apps/api/src/backend.ts` copies the jar onto the redirect. `packages/core/test/coaching/sign-in.test.ts` checks that the encoded outputs are exactly `{"signedIn":true}` and `{"signedIn":false}`.
2. ~~Do 401s reach the Foldkit client as a status?~~ Settled in Phase 3: no. They arrive as an `RpcClientError`, and Phase 4 re-checks the account when one happens (see the Phase 3 notes).
