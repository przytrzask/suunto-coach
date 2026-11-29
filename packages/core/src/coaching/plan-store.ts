import type { Effect } from "effect";
import { Context } from "effect";

import type { PlanStoreUnavailable } from "./errors.js";
import type { CheckIn, PlanFailureReason, PlanRecord } from "./plan-record.js";
import type {
  AthleteId,
  IdentifiedDraft,
  PlanId,
  PlanWeek,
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
    readonly addBlock: (
      athlete: AthleteId,
      planId: PlanId,
      block: {
        readonly block: number;
        readonly checkIn: CheckIn;
        readonly phase: string;
      }
    ) => Effect.Effect<void, PlanStoreUnavailable>;
    readonly completeBlock: (
      planId: PlanId,
      block: number,
      weeks: readonly PlanWeek[]
    ) => Effect.Effect<void, PlanStoreUnavailable>;
    readonly failBlock: (
      planId: PlanId,
      block: number,
      reason: PlanFailureReason
    ) => Effect.Effect<void, PlanStoreUnavailable>;
    readonly list: (
      athlete: AthleteId,
      limit: number
    ) => Effect.Effect<readonly PlanRecord[], PlanStoreUnavailable>;
  }
>()("@rat-stack/core/PlanStore") {}
