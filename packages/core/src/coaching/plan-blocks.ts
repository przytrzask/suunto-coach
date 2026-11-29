import { implement } from "@rat-stack/capability/implement";
import { Effect } from "effect";

import { activatePlanContract } from "../contracts.js";
import { PlanNotReady, UnknownPlan } from "./errors.js";
import { PlanStatusSchema } from "./plan-record.js";
import { CurrentAthlete, PlanStore } from "./ports.js";

export const activatePlan = implement(activatePlanContract, ({ planId }) =>
  Effect.gen(function* handleActivatePlan() {
    const athlete = yield* CurrentAthlete;
    const store = yield* PlanStore;
    const record = yield* store.read(athlete, planId);

    if (record === undefined) {
      return yield* new UnknownPlan({ planId });
    }

    if (!PlanStatusSchema.guards.Ready(record.status)) {
      return yield* new PlanNotReady({ planId, status: record.status._tag });
    }

    if (record.role === "active") {
      return record;
    }

    yield* store.activate(athlete, planId);

    return { ...record, role: "active" as const };
  })
);
