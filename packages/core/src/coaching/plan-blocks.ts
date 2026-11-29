import { implement } from "@rat-stack/capability/implement";
import { Effect } from "effect";

import {
  activatePlanContract,
  requestNextBlockContract,
} from "../contracts.js";
import {
  NoBlockLeft,
  PlanNotActive,
  PlanNotReady,
  SuuntoNotConnected,
  UnknownPlan,
} from "./errors.js";
import { blockInProgress, nextBlock } from "./next-block.js";
import { PlanJobSchema } from "./plan-job.js";
import { PlanStatusSchema } from "./plan-record.js";
import {
  CurrentAthlete,
  PlanRuns,
  PlanStore,
  TrainingHistory,
} from "./ports.js";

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

export const requestNextBlock = implement(
  requestNextBlockContract,
  ({ checkIn, planId }) =>
    Effect.gen(function* handleRequestNextBlock() {
      const athlete = yield* CurrentAthlete;
      const store = yield* PlanStore;
      const record = yield* store.read(athlete, planId);

      if (record === undefined) {
        return yield* new UnknownPlan({ planId });
      }

      if (!PlanStatusSchema.guards.Ready(record.status)) {
        return yield* new PlanNotReady({ planId, status: record.status._tag });
      }

      if (record.role !== "active") {
        return yield* new PlanNotActive({ planId });
      }

      if (blockInProgress(record.blocks)) {
        return record;
      }

      const range = nextBlock({ ...record, phases: record.status.phases });

      if (range === undefined) {
        return yield* new NoBlockLeft({ planId });
      }

      if (!(yield* (yield* TrainingHistory).connected(athlete))) {
        return yield* new SuuntoNotConnected();
      }

      yield* store.addBlock(athlete, planId, {
        block: range.block,
        checkIn,
        phase: range.phase,
      });

      const pending = (yield* store.read(athlete, planId)) ?? record;

      yield* (yield* PlanRuns).start(
        PlanJobSchema.cases.NextBlock.make({
          block: range.block,
          record: pending,
        })
      );

      return pending;
    })
);
