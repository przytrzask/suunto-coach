import type {
  DraftSession,
  PlanDraft,
  Step,
  StepEntry,
  TrainingGoal,
} from "@rat-stack/core/contracts";
import { isRepeat, stepsOf } from "@rat-stack/core/contracts";
import { Predicate } from "effect";

export interface PlanCase {
  readonly name: string;
  readonly goal: TrainingGoal;
  readonly problems: (draft: PlanDraft) => readonly string[];
}

const sessionsOf = (draft: PlanDraft): readonly DraftSession[] =>
  draft.weeks.flatMap((week) => week.sessions);

const sessionSteps = (session: DraftSession): readonly Step[] =>
  stepsOf(session.steps);

const hasRepeat = (draft: PlanDraft) =>
  sessionsOf(draft).some((session) => session.steps.some(isRepeat));

const isTimedLabel = (entry: StepEntry) =>
  !isRepeat(entry) &&
  Predicate.isTagged(entry.length, "Time") &&
  (Predicate.isTagged(entry.target, "Effort") ||
    Predicate.isTagged(entry.target, "Open"));

const problem = (failed: boolean, text: string) => (failed ? [text] : []);

const swimsInMeters = (draft: PlanDraft) => {
  const swims = sessionsOf(draft).filter(({ sport }) => sport === "swim");

  return problem(
    swims.length === 0 ||
      swims.some(
        (swim) =>
          !stepsOf(swim.steps).some(({ length }) =>
            Predicate.isTagged(length, "Distance")
          )
      ),
    "a swim session without distance steps"
  );
};

const ridesUsePower = (draft: PlanDraft) =>
  problem(
    sessionsOf(draft)
      .filter(({ sport }) => sport === "ride")
      .flatMap(sessionSteps)
      .some(({ target }) => Predicate.isTagged(target, "Speed")),
    "a ride step with a speed target"
  );

const runsSkipPower = (draft: PlanDraft) =>
  problem(
    sessionsOf(draft)
      .filter(({ sport }) => sport === "run" || sport === "trail-run")
      .flatMap(sessionSteps)
      .some(({ target }) => Predicate.isTagged(target, "Power")),
    "a run step with a power target"
  );

const strengthIsOneTimedStep = (draft: PlanDraft) => {
  const strength = sessionsOf(draft).filter(
    ({ kind, sport }) => sport === "strength" || kind === "strength"
  );

  return problem(
    strength.length === 0 ||
      strength.some(
        ({ steps }) => steps.length !== 1 || !steps.every(isTimedLabel)
      ),
    "a strength session that is not one timed effort step"
  );
};

const intervalsRepeat = (draft: PlanDraft) =>
  problem(!hasRepeat(draft), "no repeat block anywhere in the plan");

export const planCases: readonly PlanCase[] = [
  {
    goal: {
      daysPerWeek: 5,
      notes: "Swim twice a week. One bike interval session a week.",
      sports: ["swim", "ride", "run"],
      startsOn: "2027-01-04",
      title: "Olympic triathlon",
      weeks: 12,
    },
    name: "plan: triathlon steps",
    problems: (draft) => [
      ...swimsInMeters(draft),
      ...ridesUsePower(draft),
      ...runsSkipPower(draft),
      ...intervalsRepeat(draft),
    ],
  },
  {
    goal: {
      daysPerWeek: 4,
      notes: "One interval session and one long run every week.",
      raceOn: "2027-03-14",
      sports: ["run"],
      startsOn: "2027-01-04",
      title: "Half marathon",
      weeks: 10,
    },
    name: "plan: run intervals",
    problems: (draft) => [...runsSkipPower(draft), ...intervalsRepeat(draft)],
  },
  {
    goal: {
      daysPerWeek: 4,
      notes: "Add one strength session every week for injury prevention.",
      sports: ["run", "strength"],
      startsOn: "2027-01-04",
      title: "Spring 10 km",
      weeks: 8,
    },
    name: "plan: strength session",
    problems: (draft) => [
      ...strengthIsOneTimedStep(draft),
      ...runsSkipPower(draft),
    ],
  },
];
