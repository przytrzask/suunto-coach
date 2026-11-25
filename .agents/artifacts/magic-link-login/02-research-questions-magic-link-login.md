---
type: research-questions
repos:
  - identifier: przytrzask/suunto-coach
    sha: 81ad797cc0dcf9fccb1bffc5eae84979050d30c5
flow: design-discussion
---

# Research Questions: Identity, the auth cartridge, and email from a Worker

## Key Context Pointers

- Auth cartridge: `packages/auth/src/` (`auth.ts`, `auth-options.ts`, `d1-auth.ts`, `auth-service.ts`, `current-person.ts`, `current-person-middleware.ts`, `unauthenticated.ts`, `devtools.ts`, `feedback-plugin.ts`), tests in `packages/auth/test/`
- Database cartridge: `packages/database/src/` (`d1.ts`, `vendor.ts`, `migrations.ts`, `model.ts`, `schema/d1.ts`)
- Identity today: `packages/core/src/coaching/current-athlete.ts`, `training.ts` (`AthleteId`), `apps/api/src/backend.ts` (`ATHLETE_COOKIE = "sc_athlete"`), `apps/web/src/dev/backend.ts`
- Data keyed by athlete: `packages/suunto/src/` (`vault.ts`, `d1-vault.ts`, `d1-schema.ts`, `token-seal.ts`), `packages/plans/src/` (`d1-plan-store.ts`, `d1-schema.ts`, `queue-plan-runs.ts`)
- Infra: `apps/infra/alchemy.run.ts`, `.env.schema`, `skills/ship/references/project.md`
- Web: `apps/web/src/features/coach/`, `apps/web/src/client/coach/`, `apps/web/src/server/`, `apps/web/test/production-bundle.test.ts`, `apps/web/e2e/`
- Library sources: better-auth `1.7.11` (installed in `packages/auth/node_modules`), `@alchemy.run/better-auth` `2.0.0-beta.85`, `.agent_sources/github.com/better-auth/`, `.agent_sources/github.com/alchemy-run/alchemy/`
- Email: Resend (https://resend.com/docs), Cloudflare Email sending from Workers

## Research Is Read-Only

Read the repo, the installed packages, `.agent_sources/`, and public docs. Do not run `pnpm infra:plan`, `infra:deploy`, or anything that reaches Cloudflare, Resend, Suunto, or Anthropic. Do not create accounts, keys, or domains. Where a question needs one of these, say what the step would show and leave it for design.

## Questions

1. **How identity works today.** How does a request get its `CurrentAthlete`? Trace the `sc_athlete` cookie in `apps/api/src/backend.ts` (creation, attributes, lifetime), the fixed `dev-athlete` in `apps/web/src/dev/backend.ts`, and how the web server forwards cookies to the `BACKEND` Worker. Which routes (`/rpc`, `/suunto/connect`, `/suunto/callback`, `POST /suunto/disconnect`) read the athlete, and what happens when the cookie is missing?

2. **What is keyed by `AthleteId`.** Which tables and stores use `AthleteId` (Suunto vault clients, pending sign-ins, sealed tokens, plans, plan runs and queue messages), and how? `token-seal.ts` uses the athlete id as AES-GCM associated data: what happens to sealed tokens if an athlete's id changes? Which tests prove athletes can't read each other's data (`packages/core/test/coaching/coaching.test.ts`)?

3. **What `@rat-stack/auth` provides.** What do `Auth.layer`, `d1AuthLayer`, `AuthService`, `CurrentPerson`, `current-person-middleware.ts`, and `Unauthenticated` do? Which better-auth options and plugins are on (`emailAndPassword`, the feedback device plugins, `basePath: "/auth"`, `disabledPaths`)? How does `@alchemy.run/better-auth` create the D1 schema and run migrations? Which parts are rat-stack feedback leftovers, and how does the `PersonId` from `@rat-stack/database` relate to `AthleteId`? Is the cartridge wired into any app or Worker today?

4. **better-auth magic link and sessions.** What does better-auth `1.7.11` offer for email magic links: the `magicLink` plugin's options (`sendMagicLink`, link expiry and its default, single use, `disableSignUp`), the verify endpoint, and which tables it needs? How are sessions stored and read: cookie names and attributes, `getSession`, `session.expiresIn` and `updateAge` defaults, cookie cache, sign-out, and revoking sessions? Does it run on Cloudflare Workers with D1 through `@alchemy.run/better-auth`, and what does the alchemy mirror show about secrets, `baseURL`, and trusted origins?

5. **Send throttling.** What stops someone from sending many magic links to one address or from one IP? Cover better-auth's `rateLimit` options (defaults, per-path rules, `customRules`, storage: memory, database, or `secondaryStorage`, and whether memory storage works across Worker isolates), how it reads the client IP on Cloudflare (`CF-Connecting-IP`, `advanced.ipAddress`), and whether anything limits sends per email address. What do Cloudflare's Rate Limiting binding, Resend's own sending limits, and Cloudflare Turnstile offer, and does Alchemy `2.0.0-beta.85` declare any of them?

6. **Sending email from a Worker.** How would a Worker send the link with Resend (REST API or SDK, Worker compatibility, domain verification, free-tier limits, dev testing addresses)? What can Cloudflare send natively (Email Service or the `send_email` binding) and with which limits? Does Alchemy `2.0.0-beta.85` have resources for either? How are API keys handled in this repo today (`.env.schema`, varlock, Alchemy `Config` binding at plan time)?

7. **Anonymous athletes at first sign-in.** Today an anonymous athlete owns a random id in `sc_athlete`, and their Suunto connection, sealed tokens, and plans hang off it. Lay out the facts for two paths: (a) the account claims the cookie's id as its `AthleteId`, and (b) the account gets its own id and the cookie's data is moved or relinked to it. For each, which rows and queue messages must change, does a sealed token survive (`token-seal.ts` associated data), what happens when a second browser or a second anonymous id signs in to the same account, and can better-auth hooks (`databaseHooks`, `after` hooks, user id generation) carry either path? Do not choose; design does.

8. **Databases and Infra.** Which D1 databases exist (`suunto-d1`, `plans-d1`) and how does `apps/infra/alchemy.run.ts` declare and bind them? How do the Suunto and plans packages run migrations? What would `pnpm infra:plan` show for a new database, and which changes need owner sign-off (new dependencies such as a Resend SDK)?

9. **The web side and tests.** How does the coach page decide between the "Connect Suunto" state and the chat (`suuntoStatus`), and where would a signed-out state fit in the Model, Messages, and view? How do dev fakes, the production bundle test, scene tests, and the e2e setup (one shared dev backend) work, and what would they need for a sign-in flow that sends email? Which lint rules apply: `no-devtools-in-production`, `no-browser-server-imports`, `no-core-adapters`?
