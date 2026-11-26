import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Drizzle from "@alchemy.run/drizzle";
import { SignInSendingDomain } from "@rat-stack/auth";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Website } from "../web/src/website.js";
import { coachState } from "./src/state-store.js";

export default Alchemy.Stack(
  "SuuntoCoach",
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Drizzle.providers()),
    state: coachState(),
  },
  Effect.gen(function* stack() {
    yield* SignInSendingDomain;

    const website = yield* Website;

    return { websiteUrl: website.url };
  })
);
