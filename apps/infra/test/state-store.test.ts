import * as Cloudflare from "@alchemy.run/cloudflare";
import { expect, it } from "@effect/vitest";

import { coachState } from "../src/state-store.js";

it("keeps Alchemy state in the suunto-coach state store Worker", () => {
  const requested: Parameters<typeof Cloudflare.state>[0][] = [];

  coachState((options) => {
    requested.push(options);

    return Cloudflare.state(options);
  });

  expect(requested).toEqual([
    { workerName: "alchemy-state-store-suunto-coach" },
  ]);
});
