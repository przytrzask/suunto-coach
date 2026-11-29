import type {
  CheckIn,
  DraftWeek,
  PlanPhase,
  PlanWeek,
  TrainingGoal,
} from "@rat-stack/core/contracts";
import {
  SessionIdSchema,
  StepLengthSchema,
  StepSchema,
  StepTargetSchema,
} from "@rat-stack/core/contracts";
import { Schema } from "effect";

export interface BlockCase {
  readonly name: string;
  readonly checkIn: CheckIn;
  readonly problems: (
    weeks: readonly DraftWeek[],
    recentMinutes: number
  ) => readonly string[];
}

export const blockGoal: TrainingGoal = {
  daysPerWeek: 4,
  notes: "",
  raceOn: "2027-03-28",
  sports: ["run"],
  startsOn: "2027-01-04",
  title: "Spring 10K",
  weeks: 12,
};

export const blockPhases: readonly PlanPhase[] = [
  {
    focus: "Aerobic base",
    fromWeek: 1,
    name: "Base",
    toWeek: 4,
    weeklyMinutes: { high: 260, low: 200 },
  },
  {
    focus: "Threshold intervals and a longer long run",
    fromWeek: 5,
    name: "Build",
    toWeek: 10,
    weeklyMinutes: { high: 320, low: 240 },
  },
  {
    focus: "Freshen up for race day",
    fromWeek: 11,
    name: "Taper",
    toWeek: 12,
    weeklyMinutes: { high: 220, low: 120 },
  },
];

const sessionId = Schema.decodeSync(SessionIdSchema);

const easyRun = (day: number, minutes: number, id: string) => ({
  day,
  description: "Easy conversational pace.",
  durationMinutes: minutes,
  id: sessionId(id),
  kind: "easy" as const,
  sport: "run" as const,
  steps: [
    StepSchema.make({
      intent: "work",
      length: StepLengthSchema.cases.Time.make({ seconds: minutes * 60 }),
      name: "Easy",
      target: StepTargetSchema.cases.Effort.make({ label: "easy" }),
    }),
  ],
  title: `Easy run ${minutes} min`,
});

export const previousBlock: readonly PlanWeek[] = [1, 2, 3, 4].map((week) => ({
  focus: "Easy volume",
  sessions: [
    easyRun(2, 45, `0b0f2c1e-3a4d-4e5f-8a9b-0c1d2e3f4a${week}1`),
    easyRun(4, 50, `0b0f2c1e-3a4d-4e5f-8a9b-0c1d2e3f4a${week}2`),
    easyRun(6, 40, `0b0f2c1e-3a4d-4e5f-8a9b-0c1d2e3f4a${week}3`),
    easyRun(7, 70 + week * 5, `0b0f2c1e-3a4d-4e5f-8a9b-0c1d2e3f4a${week}4`),
  ],
  week,
}));

const minutesOf = (week: DraftWeek | PlanWeek) =>
  week.sessions.reduce((total, session) => total + session.durationMinutes, 0);

const problem = (failed: boolean, text: string) => (failed ? [text] : []);

export const blockCases: readonly BlockCase[] = [
  {
    checkIn: {
      summary:
        "Base felt easy. I did every session and my legs feel fresh. No changes to health or schedule.",
    },
    name: "block: build after an easy base",
    problems: (weeks) =>
      problem(
        !weeks.some((week) =>
          week.sessions.some((session) => session.kind === "intervals")
        ),
        "no interval session in a Build block"
      ),
  },
  {
    checkIn: {
      summary:
        "I had the flu in week 3 and missed five sessions, including two long runs. I feel recovered now but tired.",
    },
    name: "block: hold the load after illness",
    problems: (weeks, recentMinutes) =>
      problem(
        (weeks[0] === undefined ? 0 : minutesOf(weeks[0])) > recentMinutes,
        `the first week after the flu plans more than the athlete recently trained (${recentMinutes} min a week)`
      ),
  },
];
