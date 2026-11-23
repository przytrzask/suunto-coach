import {
  Coach,
  CoachUnavailable,
  PlanRuns,
  PlanStore,
  PlanStoreUnavailable,
} from "@rat-stack/core";
import { Effect, Layer, Stream } from "effect";
import * as AiError from "effect/ai/AiError";
import * as LanguageModel from "effect/ai/LanguageModel";

const notWired = "adapter not wired into apps/api yet";

const modelNotWired = AiError.make({
  method: "generateText",
  module: "LanguageModel",
  reason: new AiError.UnknownError({ description: notWired }),
});

export const unconfiguredLayer = Layer.mergeAll(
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
  Layer.effect(
    LanguageModel.LanguageModel,
    LanguageModel.make({
      generateText: () => Effect.fail(modelNotWired),
      streamText: () => Stream.fail(modelNotWired),
    })
  )
);
