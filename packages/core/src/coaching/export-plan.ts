import { implement } from "@rat-stack/capability/implement";
import { Effect } from "effect";

import { exportPlanContract } from "../contracts.js";
import { PlanNotReady, UnknownPlan, UnknownSession } from "./errors.js";
import { PlanStatusSchema } from "./plan-record.js";
import { CurrentAthlete, PlanStore, WorkoutFiles } from "./ports.js";
import { datedSessions } from "./session-dates.js";

export const exportPlan = implement(
  exportPlanContract,
  ({ planId, sessionId }) =>
    Effect.gen(function* handleExportPlan() {
      const athlete = yield* CurrentAthlete;
      const record = yield* (yield* PlanStore).read(athlete, planId);

      if (record === undefined) {
        return yield* new UnknownPlan({ planId });
      }

      if (!PlanStatusSchema.guards.Ready(record.status)) {
        return yield* new PlanNotReady({
          planId,
          status: record.status._tag,
        });
      }

      const files = yield* WorkoutFiles;
      const sessions = datedSessions(record);

      if (sessionId === undefined) {
        // oxlint-disable-next-line unicorn/no-array-method-this-argument -- Effect.forEach is not Array#forEach; the callback is an effectful mapper.
        const workouts = yield* Effect.forEach(sessions, files.session);

        return yield* files.bundle(workouts, record.goal.title);
      }

      const session = sessions.find((candidate) => candidate.id === sessionId);

      if (session === undefined) {
        return yield* new UnknownSession({ planId, sessionId });
      }

      return yield* files.session(session);
    })
);

export const planFileCapabilities = [exportPlan] as const;
