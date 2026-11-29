import type { Screen } from "e2e";
import { expect } from "e2e";

export const REPLY_TIMEOUT = 60_000;

export const PLAN_TIMEOUT = 240_000;

const MAX_TURNS = 6;

export const HALF_MARATHON_GOAL =
  "I want to run a half marathon on 11 April 2027. I can train 4 days a week, starting Monday 4 January 2027. Please put that in a goal card.";

const NUDGE = "Yes, that is all. Please show me the goal card now.";

const THINKING = "The coach is thinking…";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
export const say = async (screen: Screen, text: string) => {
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

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
export const chatToPlan = async (screen: Screen, goal = HALF_MARATHON_GOAL) => {
  await expect(
    screen.getByRole("textbox", { name: "Message the coach" })
  ).toBeEnabled({ timeout: REPLY_TIMEOUT });
  await say(screen, goal);
  await converseUntilGoalCard(screen, MAX_TURNS);

  const createPlan = screen.getByRole("button", { name: "Create plan" }).last();

  await expect(createPlan).toBeEnabled();
  await createPlan.click();

  await expect(screen.getByText("Your plan is ready.")).toBeVisible({
    timeout: PLAN_TIMEOUT,
  });
};

const CHECK_IN_ANSWER =
  "The last block felt about right. I did every session, my health is fine, and nothing changed in my schedule or fitness.";

const CHECK_IN_NUDGE =
  "That's everything. Please show me the check-in card for the next block now.";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
const answerUntilCard = async (
  screen: Screen,
  turnsLeft: number,
  answer: string
): Promise<void> => {
  const planBlock = screen
    .getByRole("button", { name: "Plan next block" })
    .last();

  await expect(
    screen.getByRole("textbox", { name: "Message the coach" })
  ).toBeEnabled({ timeout: REPLY_TIMEOUT });

  if (
    turnsLeft === 0 ||
    ((await planBlock.count()) > 0 && (await planBlock.isEnabled()))
  ) {
    return;
  }

  await say(screen, answer);

  await answerUntilCard(screen, turnsLeft - 1, CHECK_IN_NUDGE);
};

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
export const checkInToNextBlock = async (screen: Screen) => {
  await expect(screen.getByText(THINKING)).toBeHidden({
    timeout: REPLY_TIMEOUT,
  });
  await answerUntilCard(screen, MAX_TURNS, CHECK_IN_ANSWER);

  const planBlock = screen
    .getByRole("button", { name: "Plan next block" })
    .last();

  await expect(planBlock).toBeEnabled();
  await planBlock.click();
};
