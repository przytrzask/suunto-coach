import type { Effect } from "effect";
import { Context } from "effect";

import type { CoachUnavailable } from "./errors.js";
import type { PlanViolation, TargetBounds } from "./plan-rules.js";
import type {
  PlanDraft,
  TrainingGoal,
  TrainingHistoryData,
} from "./training.js";

export class Coach extends Context.Service<
  Coach,
  {
    readonly draft: (request: {
      readonly goal: TrainingGoal;
      readonly history: TrainingHistoryData;
      readonly baselineMinutes: number;
      readonly rampRatio: number;
      readonly rejected: readonly PlanViolation[];
      readonly targets: TargetBounds;
    }) => Effect.Effect<PlanDraft, CoachUnavailable>;
  }
>()("@rat-stack/core/Coach") {}
