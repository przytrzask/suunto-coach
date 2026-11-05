import {
  Coach,
  CoachUnavailable,
  CurrentAthlete,
  PlanRuns,
  PlanStore,
  PlanStoreUnavailable,
  SuuntoNotConnected,
  TrainingHistory,
} from "@rat-stack/core";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import { Effect, Layer, Schema } from "effect";

const notWired = "adapter not wired into apps/api yet";

export const unconfiguredLayer = Layer.mergeAll(
  Layer.succeed(
    TrainingHistory,
    TrainingHistory.of({
      connected: () => Effect.succeed(false),
      recent: () => Effect.fail(new SuuntoNotConnected()),
    })
  ),
  Layer.succeed(
    Coach,
    Coach.of({
      draft: () =>
        Effect.fail(
          new CoachUnavailable({ cause: notWired, phase: "request" })
        ),
    })
  ),
  Layer.succeed(
    PlanStore,
    PlanStore.of({
      complete: () =>
        Effect.fail(new PlanStoreUnavailable({ cause: notWired })),
      create: () => Effect.fail(new PlanStoreUnavailable({ cause: notWired })),
      fail: () => Effect.fail(new PlanStoreUnavailable({ cause: notWired })),
      list: () => Effect.fail(new PlanStoreUnavailable({ cause: notWired })),
      read: () => Effect.fail(new PlanStoreUnavailable({ cause: notWired })),
    })
  ),
  Layer.succeed(PlanRuns, PlanRuns.of({ start: () => Effect.void })),
  Layer.succeed(
    CurrentAthlete,
    Schema.decodeSync(AthleteIdSchema)("unauthenticated")
  )
);
