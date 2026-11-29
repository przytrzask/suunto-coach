import { watchActor } from "@rat-stack/capability/actor-watch";
import {
  createEffectActor,
  createEffectLogic,
  join,
  setupEffect,
} from "@xstate/effect";
import { Cause, Data, DateTime, Effect, Result, Schema, pipe } from "effect";
import { types } from "xstate";

import { SuuntoNotConnected as SuuntoNotConnectedError } from "./errors.js";
import type { TrainingHistoryUnavailable as TrainingHistoryUnavailableError } from "./errors.js";
import type { BlockRange } from "./next-block.js";
import { identifySessions } from "./plan-machine.js";
import type { CheckIn, PlanFailureReason, PlanRecord } from "./plan-record.js";
import {
  BlockStatusSchema,
  CheckInSchema,
  PlanFailureReasonSchema,
  PlanRecordSchema,
  PlanStatusSchema,
} from "./plan-record.js";
import type { PlanPolicy, PlanViolation } from "./plan-rules.js";
import {
  PlanPolicySchema,
  PlanViolationSchema,
  TargetBoundsSchema,
  baselineWeeklyMinutes,
  checkBlock,
} from "./plan-rules.js";
import { Coach, PlanStore, TrainingHistory } from "./ports.js";
import type { DraftWeek, PlanWeek, TrainingHistoryData } from "./training.js";
import {
  DraftWeekSchema,
  IsoDateSchema,
  PlanPhaseSchema,
  PlanWeekSchema,
  TrainingGoalSchema,
  TrainingHistorySchema,
} from "./training.js";

export type BlockOutcome = Data.TaggedEnum<{
  Failed: { readonly reason: PlanFailureReason };
  Ready: { readonly weeks: readonly PlanWeek[] };
}>;

export const blockOutcome = Data.taggedEnum<BlockOutcome>();

const BlockRangeSchema = Schema.Struct({
  block: Schema.Int,
  fromWeek: Schema.Int,
  phase: Schema.String,
  toWeek: Schema.Int,
});

export const recentWindow = (today: string, policy: PlanPolicy) => ({
  from: DateTime.formatIsoDateUtc(
    DateTime.subtract(DateTime.makeUnsafe(`${today}T00:00:00Z`), {
      weeks: policy.baselineWeeks,
    })
  ),
  to: today,
});

export const recentWeeklyMinutes = (
  history: TrainingHistoryData,
  today: string,
  policy: PlanPolicy
) => baselineWeeklyMinutes(history, { startsOn: today }, policy);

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

const fetchRecentHistory = createEffectLogic({
  effect: ({ input }) =>
    TrainingHistory.use((history) =>
      history.recent(input.athlete, recentWindow(input.today, input.policy))
    ),
  schemas: {
    input: Schema.Struct({
      athlete: PlanRecordSchema.fields.athlete,
      policy: PlanPolicySchema,
      today: IsoDateSchema,
    }),
  },
});

const detailBlock = createEffectLogic({
  effect: ({ input }) => Coach.use((coach) => coach.detailBlock(input)),
  schemas: {
    input: Schema.Struct({
      block: BlockRangeSchema,
      checkIn: CheckInSchema,
      goal: TrainingGoalSchema,
      history: TrainingHistorySchema,
      phases: Schema.Array(PlanPhaseSchema),
      previousWeeks: Schema.Array(PlanWeekSchema),
      rampRatio: Schema.Finite,
      recentMinutes: Schema.Int,
      rejected: Schema.Array(PlanViolationSchema),
      targets: TargetBoundsSchema,
    }),
  },
});

const saveBlock = createEffectLogic({
  effect: ({ input }) =>
    pipe(
      input.weeks,
      Effect.forEach(identifySessions),
      Effect.tap((weeks) =>
        PlanStore.use((store) =>
          store.completeBlock(input.planId, input.block, weeks)
        )
      )
    ),
  schemas: {
    input: Schema.Struct({
      block: Schema.Int,
      planId: PlanRecordSchema.fields.id,
      weeks: Schema.Array(DraftWeekSchema),
    }),
  },
});

const recordBlockFailure = createEffectLogic({
  effect: ({ input }) =>
    PlanStore.use((store) =>
      store.failBlock(input.planId, input.block, input.reason)
    ),
  schemas: {
    input: Schema.Struct({
      block: Schema.Int,
      planId: PlanRecordSchema.fields.id,
      reason: PlanFailureReasonSchema,
    }),
  },
});

interface BlockContext {
  readonly attempts: number;
  readonly block: BlockRange;
  readonly checkIn: CheckIn;
  readonly history: TrainingHistoryData | undefined;
  readonly maxAttempts: number;
  readonly outcome: BlockOutcome | undefined;
  readonly policy: PlanPolicy;
  readonly reason: PlanFailureReason | undefined;
  readonly record: PlanRecord;
  readonly rejected: readonly PlanViolation[];
  readonly today: string;
  readonly weeks: readonly DraftWeek[];
}

const historyOf = (context: BlockContext): TrainingHistoryData =>
  context.history ?? { from: context.today, to: context.today, workouts: [] };

const recentMinutesOf = (context: BlockContext) =>
  recentWeeklyMinutes(historyOf(context), context.today, context.policy);

const previousWeeks = (record: PlanRecord): readonly PlanWeek[] =>
  record.blocks.findLast((block) =>
    BlockStatusSchema.guards.Ready(block.status)
  )?.weeks ?? [];

const phasesOf = (record: PlanRecord) =>
  PlanStatusSchema.guards.Ready(record.status) ? record.status.phases : [];

export const blockMachine = setupEffect({
  actors: {
    detailBlock,
    fetchRecentHistory,
    recordBlockFailure,
    saveBlock,
  },
  schemas: {
    context: types<BlockContext>(),
    input: Schema.Struct({
      block: BlockRangeSchema,
      checkIn: CheckInSchema,
      maxAttempts: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
      policy: PlanPolicySchema,
      record: PlanRecordSchema,
      today: IsoDateSchema,
    }),
  },
}).createMachine({
  context: ({ input }) => ({
    attempts: 0,
    block: input.block,
    checkIn: input.checkIn,
    history: undefined,
    maxAttempts: input.maxAttempts,
    outcome: undefined,
    policy: input.policy,
    reason: undefined,
    record: input.record,
    rejected: [],
    today: input.today,
    weeks: [],
  }),
  initial: "fetchingHistory",
  output: ({ context }) => context.outcome,
  states: {
    detailing: {
      invoke: {
        input: ({ context }) => ({
          block: context.block,
          checkIn: context.checkIn,
          goal: context.record.goal,
          history: historyOf(context),
          phases: phasesOf(context.record),
          previousWeeks: previousWeeks(context.record),
          rampRatio: context.policy.rampRatio,
          recentMinutes: recentMinutesOf(context),
          rejected: context.rejected,
          targets: context.policy.targets,
        }),
        onDone: ({ context, event }) => {
          const attempts = context.attempts + 1;

          const violations = checkBlock(
            event.output,
            context.block,
            context.record.goal,
            recentMinutesOf(context),
            context.policy
          );

          if (violations.length === 0) {
            return {
              context: { ...context, attempts, weeks: event.output },
              target: "saving",
            };
          }

          if (attempts < context.maxAttempts) {
            return {
              context: { ...context, attempts, rejected: violations },
              reenter: true,
              target: "detailing",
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
        src: "detailBlock",
      },
    },
    failed: { type: "final" },
    fetchingHistory: {
      invoke: {
        input: ({ context }) => ({
          athlete: context.record.athlete,
          policy: context.policy,
          today: context.today,
        }),
        onDone: ({ context, event }) => ({
          context: { ...context, history: event.output },
          target: "detailing",
        }),
        onError: ({ context, event }) => ({
          context: { ...context, reason: historyFailure(event.error.cause) },
          target: "recordingFailure",
        }),
        src: "fetchRecentHistory",
      },
    },
    ready: { type: "final" },
    recordingFailure: {
      invoke: {
        input: ({ context }) => ({
          block: context.block.block,
          planId: context.record.id,
          reason: context.reason ?? CoachUnavailable.make({}),
        }),
        onDone: ({ context }) => ({
          context: {
            ...context,
            outcome: blockOutcome.Failed({
              reason: context.reason ?? CoachUnavailable.make({}),
            }),
          },
          target: "failed",
        }),
        src: "recordBlockFailure",
      },
    },
    saving: {
      invoke: {
        input: ({ context }) => ({
          block: context.block.block,
          planId: context.record.id,
          weeks: context.weeks,
        }),
        onDone: ({ context, event }) => ({
          context: {
            ...context,
            outcome: blockOutcome.Ready({ weeks: event.output }),
          },
          target: "ready",
        }),
        src: "saveBlock",
      },
    },
  },
});

export const runBlockMachine = Effect.fn("runBlockMachine")(
  function* runBlockMachine(input: {
    readonly block: BlockRange;
    readonly checkIn: CheckIn;
    readonly maxAttempts: number;
    readonly policy: PlanPolicy;
    readonly record: PlanRecord;
    readonly today: string;
  }) {
    const actor = yield* createEffectActor(blockMachine, { input });
    yield* watchActor("blockMachine", actor);
    // @effect-diagnostics-next-line anyUnknownInErrorContext:off -- Domain failures travel through the failed state; a machine-level error here means the PlanStore could not record the outcome, which the run owner redrives from the pending block.
    const outcome = yield* join(actor).pipe(Effect.orDie);

    if (outcome === undefined) {
      return yield* Effect.die(
        new Error("blockMachine completed without an outcome")
      );
    }

    return outcome;
  },
  Effect.scoped
);
