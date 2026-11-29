import type { Effect } from "effect";
import { Context } from "effect";

import type { PlanJob } from "./plan-job.js";

export class PlanRuns extends Context.Service<
  PlanRuns,
  {
    readonly start: (job: PlanJob) => Effect.Effect<void>;
  }
>()("@rat-stack/core/PlanRuns") {}
