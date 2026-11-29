import { DateTime, Schema } from "effect";

import {
  MAX_DETAILED_WEEKS,
  StepLengthSchema,
  StepTargetSchema,
  expandedSteps,
  isRepeat,
  stepSeconds,
  stepsOf,
} from "./training.js";
import type {
  DraftSession,
  DraftWeek,
  PlanDraft,
  PlanPhase,
  Step,
  TrainingGoal,
  TrainingHistoryData,
} from "./training.js";

const FractionBoundsSchema = Schema.Struct({
  max: Schema.Finite,
  min: Schema.Finite,
}).check(
  Schema.makeFilter(({ max, min }) => min > 0 && min <= max, {
    description: "a positive lower bound no higher than the upper one",
  })
);

export const TargetBoundsSchema = Schema.Struct({
  heartRate: FractionBoundsSchema,
  power: FractionBoundsSchema,
  speed: FractionBoundsSchema,
});

export type TargetBounds = typeof TargetBoundsSchema.Type;

export const PlanPolicySchema = Schema.Struct({
  baselineFloorMinutes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  baselineWeeks: Schema.Int.check(
    Schema.isBetween({ maximum: 12, minimum: 1 })
  ),
  rampRatio: Schema.Finite.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
  targets: TargetBoundsSchema,
});

export const MAX_SESSION_ENTRIES = 20;

export const MAX_REPEAT_STEPS = 6;

export const MAX_REPEAT_TIMES = 50;

export const MAX_STEP_NAME = 24;

export const MAX_SESSION_TITLE = 60;

export const STEP_DURATION_TOLERANCE_SECONDS = 120;

export const StepProblemSchema = Schema.Literals([
  "noSteps",
  "tooManyEntries",
  "repeatTimes",
  "repeatSteps",
  "stepName",
  "title",
  "lengthNotPositive",
]);

export type StepProblem = typeof StepProblemSchema.Type;

const sessionRef = {
  day: Schema.Int,
  title: Schema.String,
  week: Schema.Int,
};

export type PlanPolicy = typeof PlanPolicySchema.Type;

export const PlanViolationSchema = Schema.TaggedUnion({
  PhaseRampTooSteep: {
    allowedMinutes: Schema.Int,
    phase: Schema.String,
    receivedMinutes: Schema.Int,
  },
  PhasesDontCoverPlan: {
    expectedWeeks: Schema.Int,
    gapOrOverlapAt: Schema.Int,
  },
  RampTooSteep: {
    allowedMinutes: Schema.Int,
    receivedMinutes: Schema.Int,
    week: Schema.Int,
  },
  StepTargetOutOfBounds: {
    ...sessionRef,
    high: Schema.Finite,
    low: Schema.Finite,
    max: Schema.Finite,
    min: Schema.Finite,
    target: Schema.Literals(["power", "heartRate", "speed"]),
  },
  StepsDontMatchDuration: {
    ...sessionRef,
    durationMinutes: Schema.Int,
    stepMinutes: Schema.Int,
  },
  StepsUnfitForWatch: { ...sessionRef, problem: StepProblemSchema },
  TooManyTrainingDays: {
    allowed: Schema.Int,
    received: Schema.Int,
    week: Schema.Int,
  },
  WeeksOutOfOrder: { week: Schema.Int },
  WrongWeekCount: { expected: Schema.Int, received: Schema.Int },
});

const {
  PhaseRampTooSteep,
  PhasesDontCoverPlan,
  RampTooSteep,
  StepsUnfitForWatch,
  StepTargetOutOfBounds,
  StepsDontMatchDuration,
  TooManyTrainingDays,
  WeeksOutOfOrder,
  WrongWeekCount,
} = PlanViolationSchema.cases;

export type PlanViolation = typeof PlanViolationSchema.Type;

const DAY_MS = 86_400_000;

const dayNumber = (isoDate: string) =>
  Math.floor(
    DateTime.toEpochMillis(DateTime.makeUnsafe(`${isoDate}T00:00:00Z`)) / DAY_MS
  );

export const weekMinutes = (week: DraftWeek) =>
  week.sessions.reduce((total, session) => total + session.durationMinutes, 0);

export const trainingDays = (week: DraftWeek) =>
  new Set(week.sessions.map((session) => session.day)).size;

export const baselineWeeklyMinutes = (
  history: TrainingHistoryData,
  goal: Pick<TrainingGoal, "startsOn">,
  policy: PlanPolicy
) => {
  const end = dayNumber(goal.startsOn);
  const start = end - policy.baselineWeeks * 7;

  const seconds = history.workouts
    .filter((workout) => {
      const day = dayNumber(workout.startedOn);

      return day >= start && day < end;
    })
    .reduce((total, workout) => total + workout.durationSeconds, 0);

  return Math.max(
    policy.baselineFloorMinutes,
    Math.round(seconds / 60 / policy.baselineWeeks)
  );
};

export const detailedWeekCount = (goal: TrainingGoal) =>
  Math.min(goal.weeks, MAX_DETAILED_WEEKS);

export const phaseAllowedMinutes = (
  baseline: number,
  policy: PlanPolicy,
  toWeek: number
) => Math.floor(baseline * (1 + policy.rampRatio) ** toWeek);

const firstCoverageBreak = (
  phases: readonly PlanPhase[],
  weeks: number
): number | undefined => {
  let next = 1;

  for (const phase of phases) {
    if (phase.fromWeek !== next || phase.toWeek < phase.fromWeek) {
      return Math.min(next, phase.fromWeek);
    }

    next = phase.toWeek + 1;
  }

  return next === weeks + 1 ? undefined : Math.min(next, weeks + 1);
};

const phaseViolations = (
  phases: readonly PlanPhase[],
  goal: TrainingGoal,
  baseline: number,
  policy: PlanPolicy
): PlanViolation[] => {
  const breakAt = firstCoverageBreak(phases, goal.weeks);

  const coverage =
    breakAt === undefined
      ? []
      : [
          PhasesDontCoverPlan.make({
            expectedWeeks: goal.weeks,
            gapOrOverlapAt: breakAt,
          }),
        ];

  return [
    ...coverage,
    ...phases.flatMap((phase) => {
      const allowed = phaseAllowedMinutes(baseline, policy, phase.toWeek);

      return phase.weeklyMinutes.high > allowed
        ? [
            PhaseRampTooSteep.make({
              allowedMinutes: allowed,
              phase: phase.name,
              receivedMinutes: phase.weeklyMinutes.high,
            }),
          ]
        : [];
    }),
  ];
};

const lengthNotPositive = (step: Step) =>
  StepLengthSchema.match(step.length, {
    Distance: ({ meters }) => meters <= 0,
    Time: ({ seconds }) => seconds <= 0,
    UntilLap: () => false,
  });

const stepProblems = (session: DraftSession): readonly StepProblem[] => {
  const steps = stepsOf(session.steps);
  const repeats = session.steps.filter(isRepeat);

  const checks: readonly (readonly [boolean, StepProblem])[] = [
    [session.steps.length === 0, "noSteps"],
    [session.steps.length > MAX_SESSION_ENTRIES, "tooManyEntries"],
    [
      repeats.some(({ times }) => times < 1 || times > MAX_REPEAT_TIMES),
      "repeatTimes",
    ],
    [
      repeats.some(
        ({ steps: inner }) =>
          inner.length === 0 || inner.length > MAX_REPEAT_STEPS
      ),
      "repeatSteps",
    ],
    [steps.some(({ name }) => name.length > MAX_STEP_NAME), "stepName"],
    [
      session.title.trim() === "" || session.title.length > MAX_SESSION_TITLE,
      "title",
    ],
    [steps.some(lengthNotPositive), "lengthNotPositive"],
  ];

  return checks.flatMap(([failed, problem]) => (failed ? [problem] : []));
};

type BoundedTarget = keyof TargetBounds;

interface BoundedRange {
  readonly high: number;
  readonly kind: BoundedTarget;
  readonly low: number;
}

const boundedRange = (step: Step): readonly BoundedRange[] =>
  StepTargetSchema.match(step.target, {
    Effort: () => [],
    HeartRate: ({ high, low }) => [{ high, kind: "heartRate" as const, low }],
    Open: () => [],
    Power: ({ high, low }) => [{ high, kind: "power" as const, low }],
    Speed: ({ high, low }) => [{ high, kind: "speed" as const, low }],
  });

const outOfBounds = ({ high, kind, low }: BoundedRange, bounds: TargetBounds) =>
  low > high || low < bounds[kind].min || high > bounds[kind].max;

const targetViolations = (
  session: DraftSession,
  week: number,
  bounds: TargetBounds
): readonly PlanViolation[] =>
  stepsOf(session.steps)
    .flatMap(boundedRange)
    .filter((range) => outOfBounds(range, bounds))
    .map(({ high, kind, low }) =>
      StepTargetOutOfBounds.make({
        day: session.day,
        high,
        low,
        max: bounds[kind].max,
        min: bounds[kind].min,
        target: kind,
        title: session.title,
        week,
      })
    );

const durationViolations = (
  session: DraftSession,
  week: number
): readonly PlanViolation[] => {
  const timings = expandedSteps(session.steps).map(stepSeconds);

  if (timings.length === 0 || timings.includes(undefined)) {
    return [];
  }

  let seconds = 0;

  for (const timing of timings) {
    seconds += timing ?? 0;
  }

  return Math.abs(seconds - session.durationMinutes * 60) >
    STEP_DURATION_TOLERANCE_SECONDS
    ? [
        StepsDontMatchDuration.make({
          day: session.day,
          durationMinutes: session.durationMinutes,
          stepMinutes: Math.round(seconds / 60),
          title: session.title,
          week,
        }),
      ]
    : [];
};

export const sessionViolations = (
  session: DraftSession,
  week: number,
  policy: PlanPolicy
): readonly PlanViolation[] => [
  ...stepProblems(session).map((problem) =>
    StepsUnfitForWatch.make({
      day: session.day,
      problem,
      title: session.title,
      week,
    })
  ),
  ...targetViolations(session, week, policy.targets),
  ...durationViolations(session, week),
];

const weekViolations = (
  weeks: readonly DraftWeek[],
  expected: { readonly fromWeek: number; readonly toWeek: number },
  daysPerWeek: number,
  baseline: number,
  policy: PlanPolicy
): PlanViolation[] => {
  const violations: PlanViolation[] = [];
  const expectedWeeks = expected.toWeek - expected.fromWeek + 1;

  if (weeks.length !== expectedWeeks) {
    violations.push(
      WrongWeekCount.make({ expected: expectedWeeks, received: weeks.length })
    );
  }

  let peak = baseline;

  for (const [index, week] of weeks.entries()) {
    if (week.week !== expected.fromWeek + index) {
      violations.push(WeeksOutOfOrder.make({ week: week.week }));
    }

    const days = trainingDays(week);

    if (days > daysPerWeek) {
      violations.push(
        TooManyTrainingDays.make({
          allowed: daysPerWeek,
          received: days,
          week: week.week,
        })
      );
    }

    const minutes = weekMinutes(week);
    const allowed = Math.floor(peak * (1 + policy.rampRatio));

    if (minutes > allowed) {
      violations.push(
        RampTooSteep.make({
          allowedMinutes: allowed,
          receivedMinutes: minutes,
          week: week.week,
        })
      );
    }

    peak = Math.max(peak, Math.min(minutes, allowed));
  }

  return [
    ...violations,
    ...weeks.flatMap((week) =>
      week.sessions.flatMap((session) =>
        sessionViolations(session, week.week, policy)
      )
    ),
  ];
};

export const checkBlock = (
  weeks: readonly DraftWeek[],
  block: { readonly fromWeek: number; readonly toWeek: number },
  goal: TrainingGoal,
  recentMinutes: number,
  policy: PlanPolicy
): readonly PlanViolation[] =>
  weekViolations(weeks, block, goal.daysPerWeek, recentMinutes, policy);

export const checkPlan = (
  draft: PlanDraft,
  goal: TrainingGoal,
  history: TrainingHistoryData,
  policy: PlanPolicy
): readonly PlanViolation[] => {
  const baseline = baselineWeeklyMinutes(history, goal, policy);

  return [
    ...weekViolations(
      draft.weeks,
      { fromWeek: 1, toWeek: detailedWeekCount(goal) },
      goal.daysPerWeek,
      baseline,
      policy
    ),
    ...phaseViolations(draft.phases, goal, baseline, policy),
  ];
};
