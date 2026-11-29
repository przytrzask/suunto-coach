import { expect, test } from "e2e";
import { DateTime } from "effect";

import { chatToPlan } from "./coach-chat.js";
import { signIn } from "./sign-in.js";

const mondayWeeksAgo = (weeks: number) => {
  const today = DateTime.startOf(DateTime.nowUnsafe(), "day");
  const sinceMonday = (DateTime.getPartUtc(today, "weekDay") + 6) % 7;

  return DateTime.subtract(today, { days: sinceMonday + weeks * 7 });
};

const start = mondayWeeksAgo(4);

const raceDay = DateTime.add(start, { days: 12 * 7 - 1 });

const STARTED_GOAL = `I started training for a half marathon on Monday ${DateTime.formatIsoDateUtc(start)}, four weeks ago, and I want the plan to start on that date. The race is on Sunday ${DateTime.formatIsoDateUtc(raceDay)}. I can run 4 days a week. Please put that in a goal card.`;

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("marks each past session of the active plan done or missed from Suunto history", async ({
  app,
  screen,
}) => {
  await app.clearState();
  await signIn(app, screen, "progress@example.com");
  await app.open("/suunto/connect");
  await chatToPlan(screen, STARTED_GOAL);
  await screen.getByRole("button", { name: "View plan" }).click();
  await screen.getByRole("button", { name: "Start this plan" }).click();

  const summary = screen.getByText(/\d+ of \d+ done/u);

  await expect(summary).toBeVisible();

  const due =
    /\d+ of (?<due>\d+) done/u.exec((await summary.textContent()) ?? "")?.groups
      ?.due ?? "0";

  const marks =
    (await screen.getByText("Done", { exact: true }).count()) +
    (await screen.getByText("Missed", { exact: true }).count());

  expect(Number(due)).toBeGreaterThan(0);
  expect(marks).toBe(Number(due));
});
