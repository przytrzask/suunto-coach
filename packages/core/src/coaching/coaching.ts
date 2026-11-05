import { implement } from "@rat-stack/capability/implement";
import { Effect } from "effect";

import {
  PLAN_LIST_LIMIT,
  listPlansContract,
  readPlanContract,
  requestPlanContract,
  suuntoStatusContract,
} from "../contracts.js";
import { SuuntoNotConnected, UnknownPlan } from "./errors.js";
import {
  CurrentAthlete,
  PlanRuns,
  PlanStore,
  TrainingHistory,
} from "./ports.js";

export const requestPlan = implement(requestPlanContract, (goal) =>
  Effect.gen(function* handleRequestPlan() {
    const athlete = yield* CurrentAthlete;
    const history = yield* TrainingHistory;

    if (!(yield* history.connected(athlete))) {
      return yield* new SuuntoNotConnected();
    }

    const record = yield* (yield* PlanStore).create(athlete, goal);
    yield* (yield* PlanRuns).start(record);

    return record;
  })
);

export const readPlan = implement(readPlanContract, ({ planId }) =>
  Effect.gen(function* handleReadPlan() {
    const athlete = yield* CurrentAthlete;
    const record = yield* (yield* PlanStore).read(athlete, planId);

    if (record === undefined) {
      return yield* new UnknownPlan({ planId });
    }

    return record;
  })
);

export const listPlans = implement(listPlansContract, () =>
  Effect.gen(function* handleListPlans() {
    const athlete = yield* CurrentAthlete;

    return yield* (yield* PlanStore).list(athlete, PLAN_LIST_LIMIT);
  })
);

export const suuntoStatus = implement(suuntoStatusContract, () =>
  Effect.gen(function* handleSuuntoStatus() {
    const athlete = yield* CurrentAthlete;
    const connected = yield* (yield* TrainingHistory).connected(athlete);

    return { connected };
  })
);

export const coachingCapabilities = [
  requestPlan,
  readPlan,
  listPlans,
  suuntoStatus,
] as const;
