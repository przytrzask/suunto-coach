import type { PlanDraft, TrainingGoal } from "@rat-stack/core/contracts";
import { AthleteIdSchema } from "@rat-stack/core/contracts";
import { Schema } from "effect";

export const athleteId = Schema.decodeSync(AthleteIdSchema);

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

export const draft: PlanDraft = {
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
          kind: "easy",
          sport: "run",
        },
        {
          day: 6,
          description: "Long run, last 10' steady",
          durationMinutes: 75,
          kind: "long",
          sport: "run",
        },
      ],
      week: 1,
    },
  ],
};
