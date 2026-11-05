import { Context } from "effect";

import type { AthleteId } from "./training.js";

export class CurrentAthlete extends Context.Service<
  CurrentAthlete,
  AthleteId
>()("@rat-stack/core/CurrentAthlete") {}
