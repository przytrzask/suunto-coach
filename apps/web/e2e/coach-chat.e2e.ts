import { expect, test } from "e2e";

import { chatToPlan } from "./coach-chat.js";
import { signIn } from "./sign-in.js";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("chats to a goal card and creates a plan with real Claude", async ({
  app,
  screen,
}) => {
  await app.clearState();
  await signIn(app, screen, "chat@example.com");
  await app.open("/suunto/connect");

  await chatToPlan(screen);

  await expect(screen.getByRole("button", { name: "View plan" })).toBeVisible();
});
