import type { Effect } from "effect";
import { Context } from "effect";

import type { PlanRecord } from "./plan-record.js";

export class PlanRuns extends Context.Service<
  PlanRuns,
  {
    readonly start: (record: PlanRecord) => Effect.Effect<void>;
  }
>()("@rat-stack/core/PlanRuns") {}
