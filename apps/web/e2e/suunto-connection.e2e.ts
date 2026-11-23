import { expect, test } from "e2e";
import { DateTime, Schema } from "effect";
import {
  CalendarDateFromIsoString,
  defaultEnglishLocale,
  formatAriaLabel,
} from "foldkit/calendar";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("connects Suunto, then disconnects after confirming", async ({
  app,
  screen,
}) => {
  await app.open("/suunto/connect");

  await expect(screen.getByText("Suunto connected.")).toBeVisible();
  await expect(screen.getByText("Suunto is connected.")).toBeHidden();
  await expect(
    screen.getByRole("button", { name: "Create plan" })
  ).toBeEnabled();

  await screen.getByRole("button", { name: "Disconnect" }).click();
  await expect(
    screen.getByRole("heading", { name: "Disconnect Suunto?" })
  ).toBeVisible();

  await screen
    .getByRole("dialog")
    .getByRole("button", { name: "Disconnect" })
    .click();

  await expect(screen.getByRole("status")).toContainText(
    "Suunto is disconnected."
  );
  await expect(
    screen.getByRole("link", { name: "Connect Suunto" })
  ).toBeVisible();
});

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("picks the goal, start date, and training days with the form controls", async ({
  app,
  screen,
}) => {
  await app.open("/suunto/connect");

  await screen.getByRole("button", { name: "Goal" }).click();
  await screen.getByRole("option", { name: "Marathon" }).click();
  await expect(screen.getByRole("button", { name: "Goal" })).toContainText(
    "Marathon"
  );

  await screen.getByRole("radio", { name: "5" }).click();
  await expect(screen.getByRole("radio", { name: "5" })).toBeChecked();

  const tomorrow = DateTime.formatIsoDateUtc(
    DateTime.add(DateTime.nowUnsafe(), { days: 1 })
  );

  const tomorrowLabel = formatAriaLabel(
    Schema.decodeSync(CalendarDateFromIsoString)(tomorrow),
    defaultEnglishLocale
  );

  await screen.getByRole("button", { name: /^First week starts: /u }).click();
  await screen.getByRole("button", { name: tomorrowLabel }).click();
  await expect(
    screen.getByRole("button", { name: `First week starts: ${tomorrow}` })
  ).toBeVisible();
});
