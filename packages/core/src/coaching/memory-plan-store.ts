import { Clock, DateTime, Effect, Layer, Ref, Schema } from "effect";
import { SecureRandom } from "effect/crypto/SecureRandom";

import type { PlanRecord } from "./plan-record.js";
import { PlanStatusSchema, firstBlock } from "./plan-record.js";
import { PlanStore } from "./ports.js";
import { PlanIdSchema } from "./training.js";

export const memoryPlanStoreLayer = Layer.effect(
  PlanStore,
  Effect.gen(function* makeMemoryPlanStore() {
    const random = yield* SecureRandom;
    const plans = yield* Ref.make<readonly PlanRecord[]>([]);

    const update = (
      planId: PlanRecord["id"],
      status: PlanRecord["status"],
      blocks: PlanRecord["blocks"]
    ) =>
      Ref.update(plans, (all) =>
        all.map((record) =>
          record.id === planId && PlanStatusSchema.guards.Pending(record.status)
            ? { ...record, blocks, status }
            : record
        )
      );

    return PlanStore.of({
      activate: (athlete, planId) =>
        Ref.update(plans, (all) =>
          all.some(
            (record) => record.athlete === athlete && record.id === planId
          )
            ? all.map((record) => {
                if (record.athlete !== athlete) {
                  return record;
                }

                return {
                  ...record,
                  role: record.id === planId ? "active" : "draft",
                };
              })
            : all
        ),
      complete: (planId, draft) =>
        update(
          planId,
          PlanStatusSchema.cases.Ready.make({
            phases: draft.phases,
            rationale: draft.rationale,
          }),
          [firstBlock(draft)]
        ),
      create: Effect.fn("MemoryPlanStore.create")(
        function* create(athlete, goal) {
          const id = yield* random
            .uuidV4()
            .pipe(
              Effect.flatMap(Schema.decodeEffect(PlanIdSchema)),
              Effect.orDie
            );

          const createdAt = DateTime.formatIso(
            DateTime.makeUnsafe(yield* Clock.currentTimeMillis)
          );

          const record: PlanRecord = {
            athlete,
            blocks: [],
            createdAt,
            goal,
            id,
            role: "draft",
            status: PlanStatusSchema.cases.Pending.make({}),
          };

          yield* Ref.update(plans, (all) => [record, ...all]);

          return record;
        }
      ),
      fail: (planId, reason) =>
        update(planId, PlanStatusSchema.cases.Failed.make({ reason }), []),
      list: (athlete, limit) =>
        Ref.get(plans).pipe(
          Effect.map((all) =>
            all
              .filter((record) => record.athlete === athlete)
              .slice(0, limit)
              .map((record) => ({ ...record, blocks: [] }))
          )
        ),
      read: (athlete, planId) =>
        Ref.get(plans).pipe(
          Effect.map((all) =>
            all.find(
              (record) => record.athlete === athlete && record.id === planId
            )
          )
        ),
    });
  })
);
