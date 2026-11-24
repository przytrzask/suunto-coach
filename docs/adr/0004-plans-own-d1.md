# 0004: Plans live in their own D1 database in `@rat-stack/plans`

Accepted 2026-11-24.

## Decision

- `packages/plans` owns `plans-d1`: `plans(id, athlete, created_at, goal JSON, status JSON)` indexed by `(athlete, created_at)`. Goal and status are encoded with `TrainingGoalSchema` and `PlanStatusSchema` and read whole.
- Every query filters by athlete.
- The package follows `packages/suunto/src/d1-vault.ts`: a Drizzle schema, `Cloudflare.D1.Database` with migrations, and rows decoded at the boundary.
- Migrations are generated with `drizzle-kit` into `packages/plans/migrations/`, which `Drizzle.Schema("plans-d1-schema")` applies at deploy.

## Rejected

- A table in `suunto-d1`: it would mix plans into the Suunto OAuth vault.
- Growing `@rat-stack/database`: it is a generic two-dialect template cartridge.

## Consequences

The D1 store is tested without `@alchemy.run/test`, which no package depends on yet. `test/sqlite-d1.ts` gives Drizzle a D1 facade over `node:sqlite`, and a model test checks the store against `memoryPlanStoreLayer`.
