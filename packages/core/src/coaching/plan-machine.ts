import { watchActor } from "@rat-stack/capability/actor-watch";
import {
  createEffectActor,
  createEffectLogic,
  join,
  setupEffect,
} from "@xstate/effect";
import { Cause, Data, DateTime, Effect, Result, Schema, pipe } from "effect";
import { SecureRandom } from "effect/crypto/SecureRandom";
import { types } from "xstate";

import { SuuntoNotConnected as SuuntoNotConnectedError } from "./errors.js";
import type { TrainingHistoryUnavailable as TrainingHistoryUnavailableError } from "./errors.js";
import type { PlanFailureReason, PlanRecord } from "./plan-record.js";
import { PlanFailureReasonSchema, PlanRecordSchema } from "./plan-record.js";
import type { PlanPolicy, PlanViolation } from "./plan-rules.js";
import {
  PlanPolicySchema,
  PlanViolationSchema,
  TargetBoundsSchema,
  baselineWeeklyMinutes,
  checkPlan,
} from "./plan-rules.js";
import { Coach, PlanStore, TrainingHistory } from "./ports.js";
import type {
  IdentifiedDraft,
  PlanDraft,
  TrainingHistoryData,
} from "./training.js";
import {
  PlanDraftSchema,
  SessionIdSchema,
  TrainingGoalSchema,
  TrainingHistorySchema,
} from "./training.js";

export type PlanOutcome = Data.TaggedEnum<{
  Failed: { readonly reason: PlanFailureReason };
  Ready: { readonly draft: IdentifiedDraft };
}>;

export const planOutcome = Data.taggedEnum<PlanOutcome>();

export const historyWindow = (startsOn: string, policy: PlanPolicy) => ({
  from: DateTime.formatIsoDateUtc(
    DateTime.subtract(DateTime.makeUnsafe(`${startsOn}T00:00:00Z`), {
      weeks: policy.baselineWeeks,
    })
  ),
  to: startsOn,
});

const {
  CoachUnavailable,
  PlanRejected,
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
} = PlanFailureReasonSchema.cases;

const historyFailure = (
  cause: Cause.Cause<SuuntoNotConnectedError | TrainingHistoryUnavailableError>
): PlanFailureReason =>
  Result.match(Cause.findError(cause), {
    onFailure: () => TrainingHistoryUnavailable.make({}),
    onSuccess: (error) =>
      Schema.is(SuuntoNotConnectedError)(error)
        ? SuuntoNotConnected.make({})
        : TrainingHistoryUnavailable.make({}),
  });

const fetchHistory = createEffectLogic({
  effect: ({ input }) =>
    TrainingHistory.use((history) =>
      history.recent(
        input.record.athlete,
        historyWindow(input.record.goal.startsOn, input.policy)
      )
    ),
  schemas: {
    input: Schema.Struct({
      policy: PlanPolicySchema,
      record: PlanRecordSchema,
    }),
  },
});

const draftPlan = createEffectLogic({
  effect: ({ input }) =>
    Coach.use((coach) =>
      coach.draft({
        baselineMinutes: input.baselineMinutes,
        goal: input.goal,
        history: input.history,
        rampRatio: input.rampRatio,
        rejected: input.rejected,
        targets: input.targets,
      })
    ),
  schemas: {
    input: Schema.Struct({
      baselineMinutes: Schema.Int,
      goal: TrainingGoalSchema,
      history: TrainingHistorySchema,
      rampRatio: Schema.Finite,
      rejected: Schema.Array(PlanViolationSchema),
      targets: TargetBoundsSchema,
    }),
  },
});

const newSessionId = SecureRandom.use((random) => random.uuidV4()).pipe(
  Effect.flatMap(Schema.decodeEffect(SessionIdSchema)),
  Effect.orDie
);

export const identifySessions = (week: PlanDraft["weeks"][number]) =>
  pipe(
    week.sessions,
    Effect.forEach((session) =>
      newSessionId.pipe(Effect.map((id) => ({ ...session, id })))
    ),
    Effect.map((sessions) => ({ ...week, sessions }))
  );

export const identifyDraft = (draft: PlanDraft) =>
  pipe(
    draft.weeks,
    Effect.forEach(identifySessions),
    Effect.map((weeks): IdentifiedDraft => ({
      phases: draft.phases,
      rationale: draft.rationale,
      weeks,
    }))
  );

const savePlan = createEffectLogic({
  effect: ({ input }) =>
    identifyDraft(input.draft).pipe(
      Effect.tap((identified) =>
        PlanStore.use((store) => store.complete(input.record.id, identified))
      )
    ),
  schemas: {
    input: Schema.Struct({ draft: PlanDraftSchema, record: PlanRecordSchema }),
  },
});

const recordFailure = createEffectLogic({
  effect: ({ input }) =>
    PlanStore.use((store) => store.fail(input.record.id, input.reason)),
  schemas: {
    input: Schema.Struct({
      reason: PlanFailureReasonSchema,
      record: PlanRecordSchema,
    }),
  },
});

interface PlanContext {
  readonly attempts: number;
  readonly draft: PlanDraft | undefined;
  readonly history: TrainingHistoryData | undefined;
  readonly maxAttempts: number;
  readonly outcome: PlanOutcome | undefined;
  readonly policy: PlanPolicy;
  readonly reason: PlanFailureReason | undefined;
  readonly record: PlanRecord;
  readonly rejected: readonly PlanViolation[];
}

const emptyHistory = (record: PlanRecord): TrainingHistoryData => ({
  from: record.goal.startsOn,
  to: record.goal.startsOn,
  workouts: [],
});

export const planMachine = setupEffect({
  actors: { draftPlan, fetchHistory, recordFailure, savePlan },
  schemas: {
    context: types<PlanContext>(),
    input: Schema.Struct({
      maxAttempts: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
      policy: PlanPolicySchema,
      record: PlanRecordSchema,
    }),
  },
}).createMachine({
  context: ({ input }) => ({
    attempts: 0,
    draft: undefined,
    history: undefined,
    maxAttempts: input.maxAttempts,
    outcome: undefined,
    policy: input.policy,
    reason: undefined,
    record: input.record,
    rejected: [],
  }),
  initial: "fetchingHistory",
  output: ({ context }) => context.outcome,
  states: {
    drafting: {
      invoke: {
        input: ({ context }) => {
          const history = context.history ?? emptyHistory(context.record);

          return {
            baselineMinutes: baselineWeeklyMinutes(
              history,
              context.record.goal,
              context.policy
            ),
            goal: context.record.goal,
            history,
            rampRatio: context.policy.rampRatio,
            rejected: context.rejected,
            targets: context.policy.targets,
          };
        },
        onDone: ({ context, event }) => {
          const attempts = context.attempts + 1;

          const violations = checkPlan(
            event.output,
            context.record.goal,
            context.history ?? emptyHistory(context.record),
            context.policy
          );

          if (violations.length === 0) {
            return {
              context: { ...context, attempts, draft: event.output },
              target: "saving",
            };
          }

          if (attempts < context.maxAttempts) {
            return {
              context: { ...context, attempts, rejected: violations },
              reenter: true,
              target: "drafting",
            };
          }

          return {
            context: {
              ...context,
              attempts,
              reason: PlanRejected.make({ violations }),
              rejected: violations,
            },
            target: "recordingFailure",
          };
        },
        onError: ({ context }) => ({
          context: { ...context, reason: CoachUnavailable.make({}) },
          target: "recordingFailure",
        }),
        src: "draftPlan",
      },
    },
    failed: { type: "final" },
    fetchingHistory: {
      invoke: {
        input: ({ context }) => ({
          policy: context.policy,
          record: context.record,
        }),
        onDone: ({ context, event }) => ({
          context: { ...context, history: event.output },
          target: "drafting",
        }),
        onError: ({ context, event }) => ({
          context: {
            ...context,
            reason: historyFailure(event.error.cause),
          },
          target: "recordingFailure",
        }),
        src: "fetchHistory",
      },
    },
    ready: { type: "final" },
    recordingFailure: {
      invoke: {
        input: ({ context }) => ({
          reason: context.reason ?? CoachUnavailable.make({}),
          record: context.record,
        }),
        onDone: ({ context }) => ({
          context: {
            ...context,
            outcome: planOutcome.Failed({
              reason: context.reason ?? CoachUnavailable.make({}),
            }),
          },
          target: "failed",
        }),
        src: "recordFailure",
      },
    },
    saving: {
      invoke: {
        input: ({ context }) => ({
          draft: context.draft ?? { phases: [], rationale: "", weeks: [] },
          record: context.record,
        }),
        onDone: ({ context, event }) => ({
          context: {
            ...context,
            outcome: planOutcome.Ready({ draft: event.output }),
          },
          target: "ready",
        }),
        src: "savePlan",
      },
    },
  },
});

export const runPlanMachine = Effect.fn("runPlanMachine")(
  function* runPlanMachine(input: {
    readonly maxAttempts: number;
    readonly policy: PlanPolicy;
    readonly record: PlanRecord;
  }) {
    const actor = yield* createEffectActor(planMachine, { input });
    yield* watchActor("planMachine", actor);
    // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- Domain failures travel through the failed state; a machine-level error here means the PlanStore could not record the outcome, which the run owner redrives from the pending record.
    const outcome = yield* join(actor).pipe(Effect.orDie);

    if (outcome === undefined) {
      return yield* Effect.die(
        new Error("planMachine completed without an outcome")
      );
    }

    return outcome;
  },
  Effect.scoped
);
