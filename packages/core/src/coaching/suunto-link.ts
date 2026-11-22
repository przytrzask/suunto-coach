import type { Effect } from "effect";
import { Context } from "effect";

import type { SuuntoConnectionFailed } from "./errors.js";
import type { AthleteId } from "./training.js";

export interface SuuntoGrant {
  readonly code: string;
  readonly state: string;
}

export class SuuntoLink extends Context.Service<
  SuuntoLink,
  {
    readonly begin: (
      athlete: AthleteId,
      callbackUrl: string
    ) => Effect.Effect<string, SuuntoConnectionFailed>;
    readonly complete: (
      athlete: AthleteId,
      grant: SuuntoGrant
    ) => Effect.Effect<void, SuuntoConnectionFailed>;
    readonly disconnect: (
      athlete: AthleteId
    ) => Effect.Effect<void, SuuntoConnectionFailed>;
  }
>()("@rat-stack/core/SuuntoLink") {}
