import { AccountStatusSchema, EmailSchema } from "@rat-stack/core/contracts";
import { Option, Schema } from "effect";
import {
  Command,
  click,
  expect,
  given,
  role,
  scene,
  selector,
  submit,
  text,
  type,
} from "foldkit/scene";
import { describe, expect as vitestExpect, test } from "vitest";

import {
  LoadPlans,
  LoadStatus,
  RequestSignInLink,
} from "../src/client/coach/command.js";
import { Message } from "../src/client/coach/message.js";
import type { CoachModel } from "../src/client/coach/model.js";
import {
  Account,
  Connection,
  initialModel,
  signedOut,
} from "../src/client/coach/model.js";
import { update } from "../src/client/coach/update.js";
import { view } from "../src/features/coach/view.js";

const page = initialModel({
  connectUrl: "/suunto/connect",
  signInNotice: Option.none(),
  suuntoNotice: Option.none(),
  today: "2026-11-26",
});

const signedOutPage: CoachModel = { ...page, account: signedOut() };

describe("sign-in", () => {
  test("shows only the sign-in form while signed out", () => {
    scene(
      { update, view },
      given(signedOutPage),
      expect(role("heading", { name: "Sign in" })).toExist(),
      expect(role("textbox", { name: "Email" })).toExist(),
      expect(role("link", { name: "Connect Suunto" })).not.toExist(),
      expect(role("textbox", { name: "Message the coach" })).not.toExist()
    );
  });

  test("emails a link and asks the athlete to check their inbox", () => {
    scene(
      { update, view },
      given(signedOutPage),
      type(role("textbox", { name: "Email" }), "runner@example.com"),
      submit(selector("form")),
      Command.expectHas(RequestSignInLink({ email: "runner@example.com" })),
      expect(role("button", { name: "Sending…" })).toBeDisabled(),
      Command.resolve(
        RequestSignInLink,
        Message.SentLink({ email: "runner@example.com", expiresInMinutes: 15 })
      ),
      expect(role("heading", { name: "Check your inbox" })).toExist(),
      expect(role("status")).toContainText("runner@example.com"),
      expect(role("status")).toContainText("15 minutes"),
      click(role("button", { name: "Use a different email" })),
      expect(role("textbox", { name: "Email" })).toHaveValue(
        "runner@example.com"
      )
    );
  });

  test("shows why a link was refused and lets the athlete try again", () => {
    scene(
      { update, view },
      given(signedOutPage),
      type(role("textbox", { name: "Email" }), "runner@"),
      submit(selector("form")),
      Command.resolve(
        RequestSignInLink,
        Message.RefusedLink({
          message: "Enter a full email address, like you@example.com.",
        })
      ),
      expect(role("alert")).toContainText("Enter a full email address"),
      expect(
        role("button", { name: "Email me a sign-in link" })
      ).not.toBeDisabled()
    );
  });

  test("explains an expired link above the form", () => {
    scene(
      { update, view },
      given({ ...signedOutPage, signInNotice: Option.some("expired") }),
      expect(role("status")).toContainText("expired or was already used"),
      expect(role("textbox", { name: "Email" })).toExist()
    );
  });

  test("loads Suunto status and plans only after the account is signed in", () => {
    const out = update(
      page,
      Message.LoadedAccount({
        status: AccountStatusSchema.cases.SignedOut.make({}),
      })
    );

    vitestExpect(out.commands ?? []).toStrictEqual([]);
    vitestExpect(Account.guards.SignedOut(out.model.account)).toBe(true);

    const signedIn = update(
      page,
      Message.LoadedAccount({
        status: AccountStatusSchema.cases.SignedIn.make({
          email: Schema.decodeSync(EmailSchema)("runner@example.com"),
        }),
      })
    );

    vitestExpect(
      signedIn.commands?.map((command) => command.name)
    ).toStrictEqual([LoadStatus.name, LoadPlans.name]);
  });

  test("shows the account and a sign-out form once signed in", () => {
    scene(
      { update, view },
      given({
        ...page,
        account: Account.SignedIn({ email: "runner@example.com" }),
        connection: Connection.Disconnected(),
      }),
      expect(text("runner@example.com")).toExist(),
      expect(role("button", { name: "Sign out" })).toExist(),
      expect(selector('form[action="/auth/sign-out"]')).toHaveAttr(
        "method",
        "post"
      ),
      expect(role("link", { name: "Connect Suunto" })).toExist()
    );
  });

  test("checks the account again when a coaching call fails", () => {
    const out = update(
      { ...page, account: Account.SignedIn({ email: "runner@example.com" }) },
      Message.FailedStatus()
    );

    vitestExpect(out.commands?.map((command) => command.name)).toStrictEqual([
      "LoadAccount",
    ]);
  });
});
