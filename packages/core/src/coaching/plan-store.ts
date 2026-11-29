import type { Effect } from "effect";
import { Context } from "effect";

import type { PlanStoreUnavailable } from "./errors.js";
import type { PlanRecord, PlanFailureReason } from "./plan-record.js";
import type {
  AthleteId,
  IdentifiedDraft,
  PlanId,
  TrainingGoal,
} from "./training.js";

export class PlanStore extends Context.Service<
  PlanStore,
  {
    readonly create: (
      athlete: AthleteId,
      goal: TrainingGoal
    ) => Effect.Effect<PlanRecord, PlanStoreUnavailable>;
    readonly complete: (
      planId: PlanId,
      draft: IdentifiedDraft
    ) => Effect.Effect<void, PlanStoreUnavailable>;
    readonly fail: (
      planId: PlanId,
      reason: PlanFailureReason
    ) => Effect.Effect<void, PlanStoreUnavailable>;
    readonly read: (
      athlete: AthleteId,
      planId: PlanId
    ) => Effect.Effect<PlanRecord | undefined, PlanStoreUnavailable>;
    readonly activate: (
      athlete: AthleteId,
      planId: PlanId
    ) => Effect.Effect<void, PlanStoreUnavailable>;
    readonly list: (
      athlete: AthleteId,
      limit: number
    ) => Effect.Effect<readonly PlanRecord[], PlanStoreUnavailable>;
  }
>()("@rat-stack/core/PlanStore") {}
