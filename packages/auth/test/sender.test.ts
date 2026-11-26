import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { senderAddress, sendsFrom } from "../src/index.js";

const Label = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(10)
);

const label = (text: string) => text.replaceAll(/[^a-z0-9]/giu, "a");

describe("sign-in sender", () => {
  it.prop(
    "sends only from an address on the sending domain, with or without a display name",
    { domain: Label, local: Label, other: Label },
    ({ domain: anyDomain, local: anyLocal, other: anyOther }) => {
      const domain = `mail.${label(anyDomain)}.me`;
      const local = label(anyLocal);
      const other = `${label(anyOther)}x.me`;

      expect(sendsFrom(`Suunto Coach <${local}@${domain}>`, domain)).toBe(true);
      expect(sendsFrom(`${local}@${domain.toUpperCase()}`, domain)).toBe(true);
      expect(sendsFrom(`Suunto Coach <${local}@${other}>`, domain)).toBe(false);
      expect(sendsFrom(`${local}@evil-${domain}`, domain)).toBe(false);
    }
  );

  it("reads the address out of a display-name sender", () => {
    expect(senderAddress("Suunto Coach <Login@Mail.Trzasq.me>")).toBe(
      "login@mail.trzasq.me"
    );
  });
});
