import type { Effect } from "effect";
import { Context } from "effect";

import type {
  SuuntoNotConnected,
  TrainingHistoryUnavailable,
} from "./errors.js";
import type { AthleteId, TrainingHistoryData } from "./training.js";

export class TrainingHistory extends Context.Service<
  TrainingHistory,
  {
    readonly connected: (athlete: AthleteId) => Effect.Effect<boolean>;
    readonly recent: (
      athlete: AthleteId,
      window: { readonly from: string; readonly to: string }
    ) => Effect.Effect<
      TrainingHistoryData,
      SuuntoNotConnected | TrainingHistoryUnavailable
    >;
  }
>()("@rat-stack/core/TrainingHistory") {}
