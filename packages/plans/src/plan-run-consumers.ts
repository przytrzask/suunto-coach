import { PlanStore, runPlan } from "@rat-stack/core";
import {
  PlanFailureReasonSchema,
  PlanStatusSchema,
} from "@rat-stack/core/contracts";
import { Effect, Option } from "effect";

import type { PlanRunMessage } from "./plan-run-message.js";

const pendingPlanFor = Effect.fn("pendingPlanFor")(function* pendingPlanFor(
  message: PlanRunMessage
) {
  const store = yield* PlanStore;
  const record = yield* store.read(message.athlete, message.planId);

  return record !== undefined && PlanStatusSchema.guards.Pending(record.status)
    ? Option.some(record)
    : Option.none();
});

export const runQueuedPlan = Effect.fn("runQueuedPlan")(function* runQueuedPlan(
  message: PlanRunMessage
) {
  const record = yield* pendingPlanFor(message);

  if (Option.isSome(record)) {
    yield* runPlan(record.value);
  }
});

export const failDeadPlan = Effect.fn("failDeadPlan")(function* failDeadPlan(
  message: PlanRunMessage
) {
  const record = yield* pendingPlanFor(message);

  if (Option.isNone(record)) {
    return;
  }

  yield* Effect.logError("Plan run dead-lettered", { planId: message.planId });

  const store = yield* PlanStore;

  yield* store.fail(
    message.planId,
    PlanFailureReasonSchema.cases.CoachUnavailable.make({})
  );
});
