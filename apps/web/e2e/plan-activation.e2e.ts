import { expect, test } from "e2e";

import { chatToPlan } from "./coach-chat.js";
import { signIn } from "./sign-in.js";

const TEN_K_GOAL =
  "I want to race a 10K on 7 March 2027. I can train 3 days a week, starting Monday 4 January 2027. Please put that in a goal card.";

const ACTIVE_NOTE = /This is the plan you follow/u;

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("starting a second plan sends the first back to drafts, and the server keeps it", async ({
  app,
  screen,
}) => {
  await app.clearState();
  await signIn(app, screen, "activation@example.com");
  await app.open("/suunto/connect");

  await chatToPlan(screen);
  await screen.getByRole("button", { name: "View plan" }).click();
  await screen.getByRole("button", { name: "Start this plan" }).click();
  await expect(screen.getByText(ACTIVE_NOTE)).toBeVisible();

  await screen.getByRole("button", { name: "New chat" }).click();
  await chatToPlan(screen, TEN_K_GOAL);
  await screen.getByRole("button", { name: "View plan" }).click();
  await screen.getByRole("button", { name: "Start this plan" }).click();
  await expect(screen.getByText(ACTIVE_NOTE)).toBeVisible();

  await app.open("/");

  const plans = screen
    .getByRole("navigation", { name: "Your plans" })
    .getByRole("listitem");

  await expect(plans).toHaveCount(2);
  await expect(plans.first()).toContainText("Active");
  await expect(plans.last()).toContainText("Ready");

  await plans.last().getByRole("button").click();

  await expect(
    screen.getByRole("button", { name: "Start this plan" })
  ).toBeVisible();
  await expect(screen.getByText(ACTIVE_NOTE)).toBeHidden();
});
