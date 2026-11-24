# 0003: Plan drafting runs on a Cloudflare Queue with a dead-letter consumer

Accepted 2026-11-24.

## Context

Drafting asks Claude, runs `checkPlan`, and redrafts up to `PLAN_MAX_ATTEMPTS` times, which outlives a Worker request. `ctx.waitUntil` gives about 30 s. `localPlanRunsLayer` forks a fiber, which only works in dev.

## Decision

- `queuePlanRunsLayer` implements `PlanRuns` by sending `{ planId, athlete }` to `plan-runs`. A failed send marks the plan `Failed{CoachUnavailable}`.
- `RpcBackend` consumes `plan-runs` (batch 1, 2 retries) with `runQueuedPlan`, which runs core's `runPlan` only while the plan is `Pending`. Duplicate delivery is harmless.
- After the retries, messages move to `plan-runs-dead`; `failDeadPlan` marks the plan `Failed{CoachUnavailable}`, so no plan hangs in `Pending`.
- The consumer acts as the athlete stored in the message and plan, never as a cookie.
- `planMachine` keeps owning attempts, rules, and failure reasons. Dev keeps `localPlanRunsLayer`; both build runs through `runPlan`.

## Rejected

- A Workflow per run: a second lifecycle engine beside `planMachine`.
- A Durable Object per run: alarm and eviction handling, no built-in retry.
- Expiring stale `Pending` plans on read: the read path would write, and the cutoff is a guess.
