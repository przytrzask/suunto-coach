import { PlanStore, pendingBlock, runBlock, runPlan } from "@rat-stack/core";
import {
  PlanFailureReasonSchema,
  PlanStatusSchema,
} from "@rat-stack/core/contracts";
import { Effect, Option } from "effect";

import type { PlanRunMessage } from "./plan-run-message.js";
import { PlanRunMessageSchema } from "./plan-run-message.js";

const pendingPlanFor = Effect.fn("pendingPlanFor")(function* pendingPlanFor(
  message: PlanRunMessage
) {
  const store = yield* PlanStore;
  const record = yield* store.read(message.athlete, message.planId);

  return record !== undefined && PlanStatusSchema.guards.Pending(record.status)
    ? Option.some(record)
    : Option.none();
});

const recordWithPendingBlock = Effect.fn("recordWithPendingBlock")(
  function* recordWithPendingBlock(
    message: typeof PlanRunMessageSchema.cases.NextBlock.Type
  ) {
    const store = yield* PlanStore;
    const record = yield* store.read(message.athlete, message.planId);

    return record !== undefined &&
      Option.isSome(pendingBlock(record, message.block))
      ? Option.some(record)
      : Option.none();
  }
);

const coachUnavailable = PlanFailureReasonSchema.cases.CoachUnavailable.make(
  {}
);

export const runQueuedPlan = (message: PlanRunMessage) =>
  PlanRunMessageSchema.match(message, {
    FirstDraft: (first) =>
      pendingPlanFor(first).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.void,
            onSome: (record) => runPlan(record).pipe(Effect.asVoid),
          })
        )
      ),
    NextBlock: (next) =>
      recordWithPendingBlock(next).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.void,
            onSome: (record) =>
              runBlock(record, next.block).pipe(Effect.asVoid),
          })
        )
      ),
  });

export const failDeadPlan = (message: PlanRunMessage) =>
  PlanRunMessageSchema.match(message, {
    FirstDraft: (first) =>
      pendingPlanFor(first).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.void,
            onSome: () =>
              Effect.logError("Plan run dead-lettered", {
                planId: first.planId,
              }).pipe(
                Effect.andThen(
                  PlanStore.use((store) =>
                    store.fail(first.planId, coachUnavailable)
                  )
                )
              ),
          })
        )
      ),
    NextBlock: (next) =>
      recordWithPendingBlock(next).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.void,
            onSome: () =>
              Effect.logError("Block run dead-lettered", {
                block: next.block,
                planId: next.planId,
              }).pipe(
                Effect.andThen(
                  PlanStore.use((store) =>
                    store.failBlock(next.planId, next.block, coachUnavailable)
                  )
                )
              ),
          })
        )
      ),
  });
