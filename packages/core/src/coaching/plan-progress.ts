import { implement } from "@rat-stack/capability/implement";
import { DateTime, Effect } from "effect";

import { planProgressContract } from "../contracts.js";
import { PlanNotActive, UnknownPlan } from "./errors.js";
import type { PlanProgress, SessionProgress } from "./plan-progress-schema.js";
import { CurrentAthlete, PlanStore, TrainingHistory } from "./ports.js";
import { datedSessions } from "./session-dates.js";
import type { Sport, Workout } from "./training.js";
import type { DatedSession } from "./workout-files.js";

const SPORT_FAMILY: Record<Sport, string> = {
  other: "other",
  ride: "ride",
  run: "run",
  strength: "strength",
  swim: "swim",
  "trail-run": "run",
};

const sameSport = (left: Sport, right: Sport) =>
  SPORT_FAMILY[left] === SPORT_FAMILY[right];

export const matchSessions = (
  sessions: readonly Pick<DatedSession, "date" | "id" | "sport">[],
  workouts: readonly Pick<Workout, "sport" | "startedOn">[],
  today: string
): PlanProgress => {
  const unused = [...workouts];

  const matched = sessions.map((session): SessionProgress => {
    const index = unused.findIndex(
      (workout) =>
        workout.startedOn === session.date &&
        sameSport(workout.sport, session.sport)
    );

    if (index !== -1 && session.date <= today) {
      unused.splice(index, 1);

      return { sessionId: session.id, state: "done" };
    }

    return {
      sessionId: session.id,
      state: session.date < today ? "missed" : "upcoming",
    };
  });

  const done = matched.filter(({ state }) => state === "done").length;
  const missed = matched.filter(({ state }) => state === "missed").length;

  return { done, due: done + missed, sessions: matched };
};

const nextDay = (date: string) =>
  DateTime.formatIsoDateUtc(
    DateTime.add(DateTime.makeUnsafe(`${date}T00:00:00Z`), { days: 1 })
  );

export const planProgress = implement(planProgressContract, ({ planId }) =>
  Effect.gen(function* handlePlanProgress() {
    const athlete = yield* CurrentAthlete;
    const record = yield* (yield* PlanStore).read(athlete, planId);

    if (record === undefined) {
      return yield* new UnknownPlan({ planId });
    }

    if (record.role !== "active") {
      return yield* new PlanNotActive({ planId });
    }

    const today = DateTime.formatIsoDateUtc(yield* DateTime.now);
    const sessions = datedSessions(record);
    const first = sessions[0]?.date;

    if (first === undefined || first > today) {
      return matchSessions(sessions, [], today);
    }

    const history = yield* (yield* TrainingHistory).recent(athlete, {
      from: first,
      to: nextDay(today),
    });

    return matchSessions(sessions, history.workouts, today);
  })
);
