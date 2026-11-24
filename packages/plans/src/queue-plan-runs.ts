import * as Cloudflare from "@alchemy.run/cloudflare";
import { PlanRuns, PlanStore } from "@rat-stack/core";
import { PlanFailureReasonSchema } from "@rat-stack/core/contracts";
import * as RuntimeContext from "alchemy/RuntimeContext";
import { Effect, Layer, Schema, Stream } from "effect";

import type { PlanRunMessage } from "./plan-run-message.js";
import { PlanRunMessageSchema } from "./plan-run-message.js";

export const PlanRunsQueue = Cloudflare.Queues.Queue("plan-runs");

export const DeadPlanRunsQueue = Cloudflare.Queues.Queue("plan-runs-dead");

export const consumePlanRunMessages =
  <E, R>(handle: (message: PlanRunMessage) => Effect.Effect<void, E, R>) =>
  (messages: Stream.Stream<Cloudflare.Queues.Message>) =>
    Stream.runForEach(messages, (message) =>
      Schema.decodeUnknownEffect(PlanRunMessageSchema)(message.body).pipe(
        Effect.matchEffect({
          onFailure: () =>
            Effect.logError("Plan run message is malformed and was dropped", {
              messageId: message.id,
            }),
          onSuccess: handle,
        })
      )
    );

export const queuePlanRunsLayer = Layer.effect(
  PlanRuns,
  Effect.gen(function* makeQueuePlanRuns() {
    const store = yield* PlanStore;
    const queue = yield* PlanRunsQueue;
    const writer = yield* Cloudflare.Queues.WriteQueue(queue);

    const markUnqueued = (planId: PlanRunMessage["planId"]) =>
      store
        .fail(planId, PlanFailureReasonSchema.cases.CoachUnavailable.make({}))
        .pipe(
          Effect.catchTag("PlanStoreUnavailable", (unavailable) =>
            Effect.logError("Unqueued plan could not be marked failed", {
              failure: unavailable._tag,
              planId,
            })
          )
        );

    return PlanRuns.of({
      start: (record) =>
        Schema.encodeEffect(PlanRunMessageSchema)({
          athlete: record.athlete,
          planId: record.id,
        }).pipe(
          Effect.flatMap((body) => writer.send(body)),
          Effect.provide(RuntimeContext.RuntimeContext.phantom),
          Effect.matchEffect({
            onFailure: (failure) =>
              Effect.logError("Plan run could not be queued", {
                failure: failure._tag,
                planId: record.id,
              }).pipe(Effect.andThen(markUnqueued(record.id))),
            onSuccess: () => Effect.void,
          })
        ),
    });
  })
).pipe(Layer.provide(Cloudflare.Queues.WriteQueueBinding));
