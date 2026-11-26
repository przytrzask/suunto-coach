---
date: 2026-11-25T12:00:00+01:00
repos:
  - identifier: "przytrzask/suunto-coach"
    sha: 81ad797cc0dcf9fccb1bffc5eae84979050d30c5
topic: "Identity, the auth cartridge, and email from a Worker"
type: research
tags: [research, auth, better-auth, identity, email, rate-limit, d1, web]
status: complete
flow: design-discussion
---

# Research: Identity, the auth cartridge, and email from a Worker

## Research Question

From `02-research-questions-magic-link-login.md`:

1. How does a request get its `CurrentAthlete` today?
2. What is keyed by `AthleteId`, and what does the token seal do with it?
3. What does `@rat-stack/auth` provide, and is it wired in?
4. What do better-auth's magic link and sessions offer?
5. What throttles sending links per IP or per email?
6. How can a Worker send email: Resend or Cloudflare?
7. What changes for an anonymous athlete at first sign-in, under (a) the account keeps the cookie id or (b) the account gets its own id?
8. Which databases, secrets, and sign-offs are involved?
9. Where does a signed-out state fit in the web app, and how do tests work?

## Research Methodology

This document describes the current system using facts from code, tests, and public documentation. The research was read-only. It read the repo, the installed `better-auth` `1.7.11`, `@better-auth/core` `1.7.11`, `@alchemy.run/better-auth` and `@alchemy.run/cloudflare` `2.0.0-beta.85`, and public Resend and Cloudflare docs. It ran no checks, deploys, or `infra:plan`. Facts marked **UNVERIFIED** were not confirmed from source.

## Summary

Identity today is one random UUID per browser. `apps/api/src/backend.ts` mints it on the first request into an HttpOnly `sc_athlete` cookie that lasts 400 days and provides it to every route as `CurrentAthlete`. No sign-in exists. That id keys everything private: Suunto sign-ins, Suunto connections (whose sealed tokens bind the id as AES-GCM associated data), plans, and plan-run queue messages. Dev pins the id to `dev-athlete`.

`@rat-stack/auth` is a better-auth `1.7.11` cartridge that no app imports. It turns on email and password, carries two rat-stack "learn feedback" plugins (device authorization and a `learnFeedback` table), and exposes `Auth` (layers for D1, Hyperdrive, and memory), `CurrentPerson` (a `PersonId`, separate from `AthleteId`), and an RPC middleware that fails with `Unauthenticated`. `@alchemy.run/better-auth` runs the better-auth schema migration as an Alchemy Action at deploy time and provisions a stable random secret when none is given.

better-auth's `magicLink` plugin covers the flow: `POST /sign-in/magic-link` stores a token in the `verification` table and calls our `sendMagicLink`. `GET /magic-link/verify` consumes the token once, creates the user on first use (with `emailVerified: true`), creates a session, and sets the cookie. Links last 5 minutes by default. Sessions last 7 days and slide forward once a day. Rate limiting keys on **IP plus path only**. It is **off unless `NODE_ENV=production`**, reads `x-forwarded-for` (not `CF-Connecting-IP`), and by default counts in memory, which on Workers is per isolate. Nothing limits sends per email address.

Both email options need a domain we own; staging runs on `workers.dev` today. Resend's free tier sends 100 emails a day and 3,000 a month over a plain REST call. Cloudflare Email Service sends to any recipient only on Workers Paid, with 3,000 a month included, and Alchemy already declares its binding and sending subdomain. The web page has no signed-out state. Its `Connection` union is about Suunto only.

## Detailed Findings

### 1. Every request gets an anonymous athlete from the `sc_athlete` cookie

`handleBackend` resolves the athlete before routing (`apps/api/src/backend.ts:226-230`):

```text
handleBackend(request)
  resolveAthlete                       backend.ts:47-65
    cookie sc_athlete is a UUID v4?  → use it            (minted: false)
    else                             → SecureRandom.uuidV4 (minted: true)
  Context.add(CurrentAthlete, athlete)
  route(request)                        backend.ts:187-213
    /rpc, /rpc/*                  → coaching capabilities over RPC
    GET  /suunto/connect          → connectSuunto
    GET  /suunto/callback         → completeSuuntoConnection
    POST /suunto/disconnect       → disconnectSuunto
    else                          → 404
  remember(response)                    backend.ts:79-93
    if minted: Set-Cookie sc_athlete; HttpOnly; Path=/; SameSite=Lax; Max-Age=400 days; Secure unless localhost
```

- A missing or malformed cookie never fails. The request gets a fresh id, and the response sets the cookie (`AthleteCookieSchema`, `backend.ts:43-45`, demands UUID v4).
- `AthleteId` itself is only a branded non-empty string (`packages/core/src/coaching/training.ts:3-7`); the UUID rule lives at the cookie boundary.
- Logs carry a 12-character SHA-256 prefix of the id, never the id (`backend.ts:67-72`, `248-252`).

**How a browser reaches it.** The `Website` Worker (`apps/web/src/website.ts:5-21`) runs first for `/rpc`, `/rpc/*`, `/suunto/*` (`runWorkerFirst`) and forwards those to the private `RpcBackend` through the `BACKEND` service binding (`apps/web/src/entry.server.ts:19-34`, `apps/web/src/server/website-bindings.ts:42-56`). It forwards the whole `Request`, so cookies and headers pass through. Any new top-level path, for example `/auth/*`, would need adding to both `runWorkerFirst` and `backendPrefixes`.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Website Worker
    participant A as RpcBackend Worker
    B->>W: GET /rpc (cookie sc_athlete)
    W->>A: BACKEND.fetch(request)
    A->>A: resolveAthlete → CurrentAthlete
    A-->>W: response (+Set-Cookie if minted)
    W-->>B: response
```

**Dev.** `apps/web/src/dev/backend.ts:27-30` provides a fixed `CurrentAthlete` of `dev-athlete` to every request, with no cookie. Suunto there is `DevSuunto`, a global `Ref<boolean>` toggled by `/suunto/connect` and `/suunto/disconnect` (`dev/backend.ts:74-95`).

#### Testing Patterns

`apps/api/test/backend.test.ts` drives the real `handleBackend` with a fake Suunto. It covers minting the cookie and connecting only that athlete (`:191`), logging failures without the id (`:232`), cancelled sign-in (`:266`), and `coachTurn` acting as the cookie's athlete (`:281`).

### 2. The athlete id keys every private row, and Suunto tokens are sealed to it

| Store | Key | File |
| --- | --- | --- |
| `suunto_sign_ins` (pending OAuth, `expiresAt`, default 10 min) | `athlete_id` column, PK `state` | `packages/suunto/src/d1-schema.ts:8-15` |
| `suunto_connections` (sealed tokens) | PK `athlete_id` | `d1-schema.ts:17-20` |
| `suunto_clients`, `suunto_tool_catalogs` | not per athlete | `d1-schema.ts:3-6`, `22-25` |
| `plans` (goal and status as JSON) | `athlete` column + index | `packages/plans/src/d1-schema.ts:3-15` |
| plan-run queue messages | `{ athlete, planId }` | `packages/plans/src/plan-run-message.ts:4-7` |
| memory vault and memory plan store (tests, dev) | `Map<AthleteId, …>` | `packages/suunto/src/vault.ts:61-77`, `packages/core` memory store |

Every plan query filters by athlete (`packages/plans/src/d1-plan-store.ts:117-131`). Only `settle` (`:75-80`) updates by plan id alone, for runs already queued.

**The seal binds the id.** `token-seal.ts:39-40` uses `JSON.stringify(athlete)` as AES-256-GCM associated data. `seal(athlete, tokens)` and `open(athlete, stored)` must get the same id, or `open` fails with `TokenSealBroken`. Because the server holds `SUUNTO_TOKEN_KEY`, tokens can be re-keyed to a new id by `open(old)` then `seal(new)`. They are not lost; they only need re-sealing.

#### Testing Patterns

`packages/core/test/coaching/coaching.test.ts:180` ("hides one athlete's plans from another") and `:227` (chat reads) prove isolation over the memory stores. `packages/suunto/test/` covers the vault and seal; `packages/plans/test/` covers the D1 plan store.

### 3. `@rat-stack/auth` is an unwired better-auth cartridge with feedback leftovers

No file in `apps/` or other packages imports `@rat-stack/auth` (grep found nothing). Contents:

| Export | What it does | Kind |
| --- | --- | --- |
| `authOptions` (`auth-options.ts:15-20`) | `basePath: "/auth"`, `emailAndPassword: { enabled: true }`, device-code paths disabled, two feedback plugins | keep `basePath`; rest is rat-stack |
| `Auth` (`auth.ts`) | `Auth.layer()` picks `CloudflareD1` or `CloudflareHyperdrive` from `DatabaseVendor`; `Auth.memoryLayer(secret)` for tests | generic |
| `d1AuthLayer` (`d1-auth.ts:11-41`) | D1-only variant; error text names "the private feedback auth Worker" | feedback |
| `AuthService` (`auth-service.ts`) | the `BetterAuthInstance` tag | generic |
| `CurrentPerson` (`current-person.ts`) | `Context.Service<…, PersonId>` | generic |
| `CurrentPersonMiddleware(Layer)` (`current-person-middleware.ts:10-55`) | RPC middleware: `auth.getSession(headers)`, `null` → `Unauthenticated`, else provides `CurrentPerson` | generic |
| `feedbackDevicePlugin`, `feedbackStoragePlugin` (`feedback-plugin.ts`), `feedback.ts` (336 lines) | device authorization for `rat-stack-learn-feedback`, a `learnFeedback` table | feedback |
| `devtools.ts` | `rat_test_person` capability: signs in `<name>@rat.test` with a fixed password | dev; password based |

`PersonId` (`packages/database/src/model.ts:3-7`) and `AthleteId` are both branded non-empty strings with different brands. better-auth's default user id is a random string, not a UUID (**UNVERIFIED** exact length).

**How `@alchemy.run/better-auth` runs** (`node_modules/@alchemy.run/better-auth/src/BetterAuth.ts`):

- `secret` defaults to an `Alchemy.Random` resource, generated once and stable across deploys (`:155-158`). A string, `Redacted`, or Effect is also accepted.
- The schema migration is an Alchemy Action that runs only during `alchemy deploy` and reruns when plugins, fields, or the target database change (`:41-51`, `:167-173`, `Migrate.ts:47-171`). It never runs at plan or in the Worker.
- One better-auth instance per Worker execution; background tasks are awaited by a finalizer (`:179-213`).
- `fetch` passes a request straight to `auth.handler`; `getSession()` returns `null` for anonymous requests (`:216-241`).
- `CloudflareD1(database)` takes a `Cloudflare.D1.Database` resource (`CloudflareD1.ts`). Its doc example sets `compatibility.flags: ["nodejs_compat"]`. No Worker in this repo sets flags, but none needs to: Alchemy's default compatibility date is `2026-08-31`, after Cloudflare turned `nodejs_compat` on by default (`2026-08-04`) (`@alchemy.run/cloudflare-runtime/src/core/internal/constants.ts`, `@alchemy.run/cloudflare/src/Workers/Compatibility.ts:79-90`).
- `SecondaryStorage` is optional, and its doc warns that Cloudflare KV is **not** a fit (eventual consistency). It names a Durable Object as the consistent option (`SecondaryStorage.ts:38-52`). No ready-made layer exists.

#### Testing Patterns

`packages/auth/test/auth.test.ts:51` signs up, signs in over `auth.fetch`, reads the session cookie, and calls an RPC protected by `CurrentPersonMiddleware`, all on `Auth.memoryLayer`. `devtools.test.ts` and `feedback.test.ts` cover the leftovers. No test uses magic links.

### 4. better-auth's magic link plugin creates the user, a session, and the cookie in one verify

Source: `better-auth/dist/plugins/magic-link/index.mjs`.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as better-auth (/auth)
    participant DB as D1
    participant M as sendMagicLink (ours)
    B->>A: POST /auth/sign-in/magic-link {email, callbackURL}
    A->>DB: verification(identifier "magic-link:<token>", expiresAt now+5m)
    A->>M: { email, url, token }
    A-->>B: { status: true }
    B->>A: GET /auth/magic-link/verify?token&callbackURL
    A->>DB: consume token (atomic, once)
    A->>DB: find user by email, else create (emailVerified: true)
    A->>DB: create session
    A-->>B: Set-Cookie session; redirect callbackURL (or newUserCallbackURL)
```

| Option | Default | Source |
| --- | --- | --- |
| `expiresIn` | 300 s | `index.mjs:98`, `index.d.mts:16` |
| single use | always; `allowedAttempts` is ignored | `index.mjs:42-46`, `:167` |
| `disableSignUp` | `false` (unknown email creates a user) | `:174-189` |
| `storeToken` | `"plain"`; `"hashed"` or custom hasher available | `:42`, `:47-51` |
| `generateToken` | 32 random letters | `:89` |
| plugin rate limit | 5 per 60 s on `/sign-in/magic-link` and `/magic-link/verify` | `:210-216` |
| error redirect | `errorCallbackURL?error=INVALID_TOKEN` (also `new_user_signup_disabled`, …) | `:157-162` |

- `callbackURL`, `newUserCallbackURL`, and `errorCallbackURL` pass `originCheck`, so they must be same-origin or in `trustedOrigins` (`:134-138`).
- Sign-in has `formCsrfMiddleware` (`:74`).
- Tables: `user`, `session`, `account`, `verification`, plus `rateLimit` if database rate limiting is used.

**Sessions** (`better-auth/dist/context/create-context.mjs:147-149`, `cookies/index.mjs`):

| Setting | Default |
| --- | --- |
| `session.expiresIn` | 7 days |
| `session.updateAge` | 1 day (expiry slides forward when used after a day) |
| `session.freshAge` | 1 day |
| cookie | `better-auth.session_token`, `__Secure-` prefix when secure; prefix via `advanced.cookiePrefix` |
| cookie cache | off unless `session.cookieCache` is set |

Sign-out and session revocation are standard better-auth endpoints (`/sign-out`, `revokeSession(s)`) (**UNVERIFIED** exact paths in `1.7.11`).

#### Testing Patterns

Plugin tests live upstream in `.agent_sources/github.com/better-auth/`. This repo has none.

### 5. Send throttling is per IP and path, off by default on Workers, and never per email

Source: `better-auth/dist/api/rate-limiter/index.mjs`, `@better-auth/core/dist/utils/ip.mjs`, `@better-auth/core/dist/env/env-impl.mjs`.

```text
onRequestRateLimit(req)
  if !rateLimit.enabled → allow                 enabled default = isProduction (NODE_ENV === "production")
  ip  = getIP(req)                              headers: advanced.ipAddress.ipAddressHeaders ?? ["x-forwarded-for"]
                                                no ip → one shared bucket "no-trusted-ip" (warns once)
  key = ip + "|" + path
  rule = global (10 s / 100) → special sign-in rule (10 s / 3) → plugin rule (60 s / 5) → customRules
  storage = customStorage | secondary-storage | memory (default) | database ("rateLimit" table)
```

- **On by default only when `NODE_ENV=production`** (`create-context.mjs:172`). `NODE_ENV` is read from `process.env`, or from `globalThis` when `process` is absent (`env-impl.mjs:3`, `:31-32`). Whether a Worker here has `NODE_ENV=production` is **UNVERIFIED**. Setting `rateLimit.enabled: true` removes the doubt.
- **Cloudflare's client IP header is `CF-Connecting-IP`**. It needs `advanced.ipAddress.ipAddressHeaders: ["cf-connecting-ip"]`, or every request falls into the shared `no-trusted-ip` bucket in production. The request passes from the Website Worker to `RpcBackend` unchanged, so the header should survive (**UNVERIFIED** at runtime).
- **Memory storage is a module-level `Map`** (`index.mjs:6`). On Workers that is one counter per isolate, so limits are loose.
- **Database storage** works on D1. It uses atomic `incrementOne` updates and prunes old rows (`:79-186`).
- **`customRules`** can be a function of the request (`:259-276`). It can change the limit or return `false`, but the key stays IP plus path, so **nothing counts per email address**.

Other tools:

| Tool | What it gives | Alchemy | Source |
| --- | --- | --- | --- |
| Workers Rate Limiting binding | `limit({ key })` with any key (an email works), period 10 or 60 s, per Cloudflare location, approximate | `Cloudflare.RateLimit` (`Workers/RateLimit.ts`) | [docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) |
| Turnstile | bot challenge on the form, server-side verify | `Cloudflare.Turnstile.Widget` (`Turnstile/Widget.ts`) | Cloudflare docs |
| Resend | 10 requests/s per team; free 100/day, 3,000/month; 429 when over | none | [usage limits](https://resend.com/docs/api-reference/rate-limit) |
| Cloudflare Email Service | per-account daily quota that grows with reputation; `E_DAILY_LIMIT_EXCEEDED` | `Cloudflare.Email.*` | [limits](https://developers.cloudflare.com/email-service/platform/limits/) |

### 6. Both email providers need a domain we own; Cloudflare also needs Workers Paid

Staging is `workersDev: true` with no custom domain (`apps/web/src/website.ts:19`).

|  | Resend | Cloudflare Email Service |
| --- | --- | --- |
| Send from a Worker | REST `POST https://api.resend.com/emails` with a bearer key, or the `resend` SDK (new dependency) | `send_email` binding: `Cloudflare.Email.SendEmail` plus `Cloudflare.Email.Send` (`Email/SendEmail.ts`, `Send.ts`) |
| Domain | verify a domain at resend.com; `onboarding@resend.dev` sends **only to the account owner's address** ([403 doc](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)) | `Cloudflare.Email.SendingSubdomain` on a zone with Cloudflare DNS; DKIM, SPF, and return-path set automatically (`SendingSubdomain.ts:78-80`, `52-56`) |
| Who can receive | anyone, once the domain is verified | Workers Paid: anyone; Workers Free: only verified addresses ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)) |
| Price and quota | free 100/day, 3,000/month; paid plans from Pro | Paid: 3,000/month included, then $0.35 per 1,000 |
| Secret | `RESEND_API_KEY` | none (binding) |
| Dev and tests | test addresses `delivered@resend.dev`, `bounced@resend.dev` ([test emails](https://resend.com/docs/dashboard/emails/send-test-emails)) | under `alchemy dev`, `send()` writes `.eml` files to `.alchemy/local/email` (`SendEmail.ts:38-42`) |
| Idempotency | `Idempotency-Key` header, 24 h | not documented in pages read |
| better-auth guide | [Send Better Auth emails with Resend](https://resend.com/docs/send-with-better-auth) | [Email a login link](https://developers.cloudflare.com/email-service/examples/email-sending/magic-link/) |

Whether this Cloudflare account is on Workers Paid, and which domain it controls, is **UNVERIFIED**. Research did not query the account.

### 7. Anonymous athletes at first sign-in: facts for both paths

Data hanging off an anonymous id today: `suunto_sign_ins` (expires in minutes), `suunto_connections` (one row, sealed to the id), `plans` rows, and in-flight `plan-runs` messages.

| Question | (a) Account keeps the cookie id as its `AthleteId` | (b) Account has its own id; anonymous data moves |
| --- | --- | --- |
| Rows to change on first sign-in | none; store a link from account to athlete id | `plans.athlete`, `suunto_connections.athlete_id` (re-seal), live `suunto_sign_ins` |
| Sealed tokens | survive unchanged | need `open(old)` + `seal(new)` in one step |
| Queued plan runs | unaffected | carry the old id; `runQueuedPlan` reads history for that id, so a run in flight during the move may fail as not connected; `settle` still finds the plan by id |
| Second browser, same account | gets a new anonymous id; must switch to the account's id, and the second id's data is orphaned or merged | same merge question |
| Two connected anonymous ids → one account | `suunto_connections` PK is per athlete; the account can point at one | moving both collides on the PK; one must be dropped |
| better-auth hooks | `databaseHooks.user.create.before` may return `{ data: { id } }`: the result is merged and the adapter is called with `forceAllowId: true` (`better-auth/dist/db/with-hooks.mjs:9-29`). The hook also gets the endpoint context, so it can read the request's cookie | `databaseHooks.user.create.after` and `session.create.after` see the new user id and the endpoint context (`with-hooks.mjs:31-39`) |
| Mapping `PersonId` → `AthleteId` | `user.id` can be forced to the cookie id at creation, so `AthleteId` = `user.id`; only the first browser's id can win | `AthleteId` = `user.id` |

### 8. D1 databases are declared by adapter packages, and secrets bind at plan time

- Each adapter declares its own D1 database plus a Drizzle schema resource. The Stack only yields `Website` (`apps/infra/alchemy.run.ts:16-20`). The databases come in through `RpcBackend`'s layers:
  - `plans-d1`: `packages/plans/src/d1-plan-store.ts:28-36`, migrations in `packages/plans/migrations/`
  - `suunto-d1`: `packages/suunto/src/d1-vault.ts:29-36`, migrations in `packages/suunto/migrations/`
- The pattern is `Drizzle.Schema(id, { dialect: "sqlite", out, schema })` → `Cloudflare.D1.Database(name, { migrations })`. better-auth would instead migrate through its own Action (§3).
- Queues: `plan-runs` and `plan-runs-dead` (`apps/api/src/rpc-worker.ts:67-84`).
- Config: services read `Config.Redacted("ANTHROPIC_API_KEY")` and `Config.Redacted("SUUNTO_TOKEN_KEY")` (`packages/coach-anthropic/src/coach-config.ts:7`, `packages/suunto/src/suunto-config.ts:19`). Alchemy binds every `Config` the Worker reads at init into its env at plan time. Values come from `.env.local` through `varlock run` (`skills/ship/references/project.md`; `06-structure-outline-coach-chat.md` gotchas). A new key such as `RESEND_API_KEY` would follow the same path and be declared in `.env.schema` as `@sensitive`.
- A new database would appear in `infra:plan` as a new `Cloudflare.D1.Database` plus its migration resource (from source; plan not run).

**Sign-off** (AGENTS.md, Boundaries): adding or changing a dependency version needs owner sign-off.

- `better-auth@1.7.11` and `@alchemy.run/better-auth@2.0.0-beta.85` are already pinned and installed. The latter is in `minimumReleaseAgeExclude` (`pnpm-workspace.yaml:29`).
- A `resend` SDK would be new; a REST call through Effect `HttpClient` adds no dependency.
- `@rat-stack/auth` is a workspace package, but adding it to `apps/api` adds a dependency edge.
- An `infra:deploy` whose plan replaces or deletes a resource needs sign-off.

### 9. The page has no signed-out state; its `Connection` union is about Suunto

`apps/web/src/client/coach/model.ts`:

```text
CoachFlags   { connectUrl, suuntoNotice: Option, today }               :23-27
Model        { chat, connectUrl, connection, disconnectDialog,
               plans, selected, suuntoNotice }                          :42-50
Connection = Checking | Connected | Disconnected | Unreachable          :31-36
```

- `init` fires the `suuntoStatus` Command (`command.ts:14`). Its result sets `connection`, and `SuuntoNotConnected` maps to `Disconnected` (`command.ts:37`).
- The view (`features/coach/view.ts`) shows "Checking your Suunto connection…" (`:24`), the connected banner with Disconnect (`:30`), or the "Connect Suunto" card (`:49`), then the chat.
- `/suunto/connect` is a plain link that leaves the page; `/suunto/disconnect` is a form POST behind a `@foldkit/ui` dialog (`model.ts:38-40`).
- The server renders only `/`, with `cache-control: private, no-store` (`entry.server.ts:36-66`). Flags come from the URL (`?suunto=`), not from the session.

**Design system** (`apps/web/src/client/coach.css`, `features/coach/styles.ts`): shadcn neutral tokens in OKLCH (`--background oklch(1 0 0)`, `--foreground oklch(0.145 0 0)`, `--primary oklch(0.205 0 0)`, `--border oklch(0.922 0 0)`, `--destructive oklch(0.577 0.245 27.325)`). Focus ring `--ring: #ff1493`. Success and warning banners use emerald-50/900 and amber-50/900. `--radius: 0.625rem`. Layout is `max-w-2xl`, headings `text-3xl font-semibold`, and `control` and `button.{primary,secondary,danger}` class strings are already defined. The `mockup-coach-chat.png` from coach-chat shows the result.

#### Testing Patterns

- Scene tests: `apps/web/test/coach.scene.test.ts`, `coach-chat.scene.test.ts` (Foldkit `update` and view without a browser).
- `apps/web/test/production-bundle.test.ts:9-13` fails if the build contains `"Development coach only"`, `"@rat-stack/web/DevSuunto"`, or `"dev-athlete"`.
- e2e: `apps/web/e2e.config.ts` runs `vite dev` under `varlock run` with **one worker** against one shared dev backend. `e2e/suunto-connection.e2e.ts` opens `/suunto/connect` and checks the connected and disconnected states; `coach-chat.e2e.ts` covers chat.
- Lint (`oxlint.config.ts`, `scripts/oxlint-plugin-boundaries.ts`):
  - `no-browser-server-imports` (`:93`): browser code imports only contracts and the RPC group.
  - `no-feature-transport` (`:99`): features never fetch.
  - `no-core-adapters` (`:145`): provider code stays out of core, so better-auth and email stay out of `packages/core`.
  - `no-devtools-in-production` (`:147`): it covers `@rat-stack/auth/devtools`.

## Code References

Key files; not exhaustive.

- **Identity**:
  - `apps/api/src/backend.ts`: cookie, routes
  - `apps/api/src/rpc-worker.ts`: Worker, layers, queues
  - `apps/web/src/dev/backend.ts`: `dev-athlete`
  - `packages/core/src/coaching/current-athlete.ts`, `training.ts`
- **Athlete-keyed data**:
  - `packages/suunto/src/d1-schema.ts`, `d1-vault.ts`, `token-seal.ts`, `vault.ts`
  - `packages/plans/src/d1-schema.ts`, `d1-plan-store.ts`, `plan-run-message.ts`, `queue-plan-runs.ts`
- **Auth cartridge**:
  - `packages/auth/src/*`
  - `packages/auth/test/auth.test.ts`
  - `packages/database/src/model.ts`
- **Libraries**:
  - `packages/auth/node_modules/better-auth/dist/plugins/magic-link/index.mjs`, `dist/api/rate-limiter/index.mjs`, `dist/context/create-context.mjs`, `dist/cookies/index.mjs`
  - `@better-auth/core/dist/utils/ip.mjs`, `dist/env/env-impl.mjs`
  - `@alchemy.run/better-auth/src/BetterAuth.ts`, `CloudflareD1.ts`, `SecondaryStorage.ts`, `Migrate.ts`
  - `@alchemy.run/cloudflare/src/Email/*`, `Workers/RateLimit.ts`, `Turnstile/Widget.ts`
- **Infra**: `apps/infra/alchemy.run.ts`, `apps/web/src/website.ts`, `.env.schema`, `pnpm-workspace.yaml`, `skills/ship/references/project.md`
- **Web**: `apps/web/src/entry.server.ts`, `src/client/coach/{model,command,update}.ts`, `src/features/coach/{view,styles}.ts`, `src/client/coach.css`
- **Tests**: `apps/api/test/backend.test.ts`, `packages/core/test/coaching/coaching.test.ts`, `apps/web/test/*`, `apps/web/e2e/*`
- **External**:
  - [Resend + Workers](https://resend.com/docs/send-with-cloudflare-workers)
  - [Resend quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)
  - [Resend + Better Auth](https://resend.com/docs/send-with-better-auth)
  - [CF Email pricing](https://developers.cloudflare.com/email-service/platform/pricing/)
  - [CF Email limits](https://developers.cloudflare.com/email-service/platform/limits/)
  - [CF Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Architecture Documentation

```text
Browser ──► Website Worker (Foldkit SSR, runWorkerFirst /rpc, /suunto/*)
              └─ BACKEND service binding ──► RpcBackend Worker
                    resolveAthlete (sc_athlete) → CurrentAthlete
                    capabilities (packages/core) via toRpc
                    adapters: suunto (suunto-d1), plans (plans-d1, queues), coach-anthropic
```

Capabilities read `CurrentAthlete`; adapters own their D1 database and migrations; apps compose layers. `@rat-stack/auth` follows a different identity type (`CurrentPerson`/`PersonId`) and gates RPC with middleware rather than a per-request context value. Today nothing joins the two.

## Open Questions

1. Does the deployed `RpcBackend` see `NODE_ENV=production` (through `process.env` or a bundler define), and does `CF-Connecting-IP` reach it through the service binding? Both decide whether better-auth's default rate limit works. Explicit `rateLimit.enabled: true` and `ipAddressHeaders` would avoid relying on either.
2. Is the Cloudflare account on Workers Paid, and which domain (if any) can send mail? Needs the owner or a read of the account.

Answered in the follow-up pass: `databaseHooks.user.create.before` can set `user.id` (§7), and Workers here get `nodejs_compat` by default (§3).
