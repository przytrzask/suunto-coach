import type { IdentifiedDraft, TrainingGoal } from "@rat-stack/core/contracts";
import {
  AthleteIdSchema,
  RepeatSchema,
  SessionIdSchema,
  StepLengthSchema,
  StepSchema,
  StepTargetSchema,
} from "@rat-stack/core/contracts";
import { Schema } from "effect";

export const athleteId = Schema.decodeSync(AthleteIdSchema);

const sessionId = Schema.decodeSync(SessionIdSchema);

export const halfMarathon: TrainingGoal = {
  daysPerWeek: 4,
  notes: "",
  sports: ["run"],
  startsOn: "2026-11-09",
  title: "Half marathon",
  weeks: 10,
};

export const ironman: TrainingGoal = {
  daysPerWeek: 6,
  notes: 'Knee "niggle" — zawsze rozgrzewka 🦵',
  raceOn: "2027-08-21",
  sports: ["swim", "ride", "run"],
  startsOn: "2026-12-07",
  title: "Ironman Kraków",
  weeks: 37,
};

export const draft: IdentifiedDraft = {
  phases: [
    {
      focus: "Aerobic base",
      fromWeek: 1,
      name: "Base",
      toWeek: 6,
      weeklyMinutes: { high: 300, low: 200 },
    },
    {
      focus: "Threshold and long run",
      fromWeek: 7,
      name: "Build",
      toWeek: 10,
      weeklyMinutes: { high: 360, low: 240 },
    },
  ],
  rationale: "Start from your last four weeks and add 10% at most.",
  weeks: [
    {
      focus: "Easy volume",
      sessions: [
        {
          day: 2,
          description: "Easy 40' Z2",
          durationMinutes: 40,
          id: sessionId("6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7"),
          kind: "easy",
          sport: "run",
          steps: [
            StepSchema.make({
              intent: "work",
              length: StepLengthSchema.cases.Time.make({ seconds: 2400 }),
              name: "Z2",
              target: StepTargetSchema.cases.HeartRate.make({
                high: 0.75,
                low: 0.65,
              }),
            }),
          ],
          title: "Easy run",
        },
        {
          day: 6,
          description: "Long run, last 10' steady",
          durationMinutes: 75,
          id: sessionId("0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d"),
          kind: "long",
          sport: "run",
          steps: [
            StepSchema.make({
              intent: "work",
              length: StepLengthSchema.cases.Time.make({ seconds: 3900 }),
              name: "Long",
              target: StepTargetSchema.cases.Effort.make({ label: "easy" }),
            }),
            RepeatSchema.make({
              steps: [
                StepSchema.make({
                  intent: "work",
                  length: StepLengthSchema.cases.Distance.make({ meters: 400 }),
                  name: "Steady",
                  target: StepTargetSchema.cases.Speed.make({
                    high: 0.9,
                    low: 0.85,
                  }),
                }),
              ],
              times: 2,
            }),
          ],
          title: "Long run",
        },
      ],
      week: 1,
    },
  ],
};
