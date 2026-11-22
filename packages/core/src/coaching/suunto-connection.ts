import { implement } from "@rat-stack/capability/implement";
import { Effect } from "effect";

import {
  completeSuuntoConnectionContract,
  connectSuuntoContract,
  disconnectSuuntoContract,
} from "../contracts.js";
import { CurrentAthlete, SuuntoLink } from "./ports.js";

export const connectSuunto = implement(
  connectSuuntoContract,
  ({ callbackUrl }) =>
    Effect.gen(function* handleConnectSuunto() {
      const athlete = yield* CurrentAthlete;

      const authorizeUrl = yield* (yield* SuuntoLink).begin(
        athlete,
        callbackUrl
      );

      return { authorizeUrl };
    })
);

export const completeSuuntoConnection = implement(
  completeSuuntoConnectionContract,
  (grant) =>
    Effect.gen(function* handleCompleteSuuntoConnection() {
      const athlete = yield* CurrentAthlete;
      yield* (yield* SuuntoLink).complete(athlete, grant);

      return { connected: true };
    })
);

export const disconnectSuunto = implement(disconnectSuuntoContract, () =>
  Effect.gen(function* handleDisconnectSuunto() {
    const athlete = yield* CurrentAthlete;
    yield* (yield* SuuntoLink).disconnect(athlete);

    return { connected: false };
  })
);

export const suuntoConnectionCapabilities = [
  connectSuunto,
  completeSuuntoConnection,
  disconnectSuunto,
] as const;
