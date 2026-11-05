import * as Cloudflare from "@alchemy.run/cloudflare";

export const coachStateStoreName = "alchemy-state-store-suunto-coach";

export const coachState = (state = Cloudflare.state) =>
  state({ workerName: coachStateStoreName });
