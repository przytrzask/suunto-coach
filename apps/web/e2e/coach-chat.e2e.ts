import type { Screen } from "e2e";
import { expect, test } from "e2e";

import { signIn } from "./sign-in.js";

const REPLY_TIMEOUT = 60_000;

const PLAN_TIMEOUT = 240_000;

const MAX_TURNS = 6;

const GOAL =
  "I want to run a half marathon on 11 April 2027. I can train 4 days a week, starting Monday 4 January 2027. Please put that in a goal card.";

const NUDGE = "Yes, that is all. Please show me the goal card now.";

const THINKING = "The coach is thinking…";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
const say = async (screen: Screen, text: string) => {
  await screen.getByRole("textbox", { name: "Message the coach" }).fill(text);
  await screen.getByRole("button", { name: "Send" }).click();
  await expect(screen.getByText(THINKING)).toBeVisible();
  await expect(screen.getByText(THINKING)).toBeHidden({
    timeout: REPLY_TIMEOUT,
  });
  await expect(screen.getByRole("button", { name: "Try again" })).toBeHidden();
};

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
const converseUntilGoalCard = async (
  screen: Screen,
  turnsLeft: number
): Promise<void> => {
  const createPlan = screen.getByRole("button", { name: "Create plan" }).last();

  await expect(
    screen.getByRole("textbox", { name: "Message the coach" })
  ).toBeEnabled({ timeout: REPLY_TIMEOUT });

  if (
    turnsLeft === 0 ||
    ((await createPlan.count()) > 0 && (await createPlan.isEnabled()))
  ) {
    return;
  }

  await say(screen, NUDGE);

  await converseUntilGoalCard(screen, turnsLeft - 1);
};

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("chats to a goal card and creates a plan with real Claude", async ({
  app,
  screen,
}) => {
  await app.clearState();
  await signIn(app, screen, "chat@example.com");
  await app.open("/suunto/connect");

  await expect(
    screen.getByRole("textbox", { name: "Message the coach" })
  ).toBeEnabled({ timeout: REPLY_TIMEOUT });
  await say(screen, GOAL);
  await converseUntilGoalCard(screen, MAX_TURNS);

  const createPlan = screen.getByRole("button", { name: "Create plan" }).last();

  await expect(createPlan).toBeEnabled();
  await createPlan.click();

  await expect(screen.getByText("Your plan is ready.")).toBeVisible({
    timeout: PLAN_TIMEOUT,
  });
  await expect(screen.getByRole("button", { name: "View plan" })).toBeVisible();
});
