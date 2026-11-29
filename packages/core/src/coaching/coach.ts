import type { Effect } from "effect";
import { Context } from "effect";

import type { CoachUnavailable } from "./errors.js";
import type { BlockRange } from "./next-block.js";
import type { CheckIn } from "./plan-record.js";
import type { PlanViolation, TargetBounds } from "./plan-rules.js";
import type {
  DraftWeek,
  PlanDraft,
  PlanPhase,
  PlanWeek,
  TrainingGoal,
  TrainingHistoryData,
} from "./training.js";

export interface BlockRequest {
  readonly goal: TrainingGoal;
  readonly phases: readonly PlanPhase[];
  readonly block: BlockRange;
  readonly previousWeeks: readonly PlanWeek[];
  readonly checkIn: CheckIn;
  readonly history: TrainingHistoryData;
  readonly recentMinutes: number;
  readonly rampRatio: number;
  readonly rejected: readonly PlanViolation[];
  readonly targets: TargetBounds;
}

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
    readonly detailBlock: (
      request: BlockRequest
    ) => Effect.Effect<readonly DraftWeek[], CoachUnavailable>;
  }
>()("@rat-stack/core/Coach") {}
