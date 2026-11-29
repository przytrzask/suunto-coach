import { Effect, FiberSet, Layer } from "effect";
import type { SecureRandom } from "effect/crypto/SecureRandom";

import type { CoachingConfig } from "./coaching-config.js";
import { PlanJobSchema } from "./plan-job.js";
import { planRunSettings, runBlock, runPlan } from "./plan-run.js";
import type { Coach, PlanStore, TrainingHistory } from "./ports.js";
import { PlanRuns } from "./ports.js";

export const localPlanRunsLayer = Layer.effect(
  PlanRuns,
  Effect.gen(function* makeLocalPlanRuns() {
    yield* planRunSettings;

    const services = yield* Effect.context<
      Coach | CoachingConfig | PlanStore | SecureRandom | TrainingHistory
    >();

    const runs = yield* FiberSet.make();

    return PlanRuns.of({
      start: (job) =>
        FiberSet.run(
          runs,
          PlanJobSchema.match(job, {
            FirstDraft: ({ record }) => runPlan(record),
            NextBlock: ({ block, record }) => runBlock(record, block),
          }).pipe(Effect.provide(services))
        ).pipe(Effect.asVoid),
    });
  })
);
