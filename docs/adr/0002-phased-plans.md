# 0002: Goals are free-form; plans are phases plus up to 4 detailed weeks

Accepted 2026-11-24.

## Context

The form offered six running events and plans up to 24 weeks, every week in full detail. Athletes train for any sport, and far weeks are guesses that get adjusted anyway.

## Decision

- `TrainingGoal` is `title`, `sports` (unique, non-empty), optional `raceOn` (inside the last plan week), `startsOn`, `weeks` 1–52, `daysPerWeek` 2–7, `notes`.
- `PlanDraft` has 1–8 `phases` covering week 1 to `goal.weeks`, each with a focus and a weekly-minutes range, and `min(goal.weeks, 4)` detailed weeks.
- `checkPlan` adds `PhasesDontCoverPlan` and `PhaseRampTooSteep` (a phase's high ≤ baseline × (1 + ramp)^`toWeek`). The coach proposes; `checkPlan` decides.
- `goal.sports` guides the coach and is not a rule, so cross-training stays allowed.

## Rejected

- A longer fixed event list, running only, and full detail for every week.
- `SportNotInGoal`: it would block useful cross-training.

## Consequences

Later features (adjusting a plan, detailing the next block) extend a living plan instead of regenerating it.
