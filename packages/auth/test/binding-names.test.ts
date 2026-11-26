// @effect-diagnostics nodeBuiltinImport:off -- This test reads the checked-in .env.schema from disk.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { EMAIL_THROTTLE_BINDING, SIGN_IN_EMAIL_BINDING } from "../src/index.js";

const declaredSettings = readFileSync(
  new URL("../../../.env.schema", import.meta.url),
  "utf-8"
)
  .split("\n")
  .map((line) => /^(?<name>[A-Z][A-Z0-9_]*)=/u.exec(line)?.groups?.name)
  .filter((name) => name !== undefined);

describe("Worker binding names", () => {
  it("never reuse a setting name, which Alchemy would read as that setting at runtime", () => {
    expect(declaredSettings).toContain("SIGN_IN_EMAIL_LIMIT");

    for (const binding of [EMAIL_THROTTLE_BINDING, SIGN_IN_EMAIL_BINDING]) {
      expect(declaredSettings, `${binding} is also a setting`).not.toContain(
        binding
      );
    }
  });
});
