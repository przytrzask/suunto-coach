import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  sessionFromWire,
  sessionToWire,
} from "../../src/coaching/session-from-wire.js";
import { DraftSessionSchema, StepSchema } from "../../src/coaching/training.js";

const RepeatOfMany = Schema.TaggedStruct("Repeat", {
  steps: Schema.Array(StepSchema).check(Schema.isMaxLength(8)),
  times: Schema.Int.check(
    Schema.makeFilter((times) => times !== 1, {
      description: "a repeat count other than one, which the wire inlines",
    })
  ),
});

const SessionSchema = Schema.Struct({
  ...DraftSessionSchema.fields,
  steps: Schema.Array(Schema.Union([StepSchema, RepeatOfMany])).check(
    Schema.isMaxLength(12)
  ),
});

const sameSession = Schema.toEquivalence(SessionSchema);

describe("session wire format", () => {
  it.prop(
    "decodes every session it encodes back to the same session",
    { session: SessionSchema },
    ({ session }) => {
      expect(
        sameSession(sessionFromWire(sessionToWire(session)), session)
      ).toBe(true);
    },
    { arbitrary: { runs: 300 } }
  );
});
