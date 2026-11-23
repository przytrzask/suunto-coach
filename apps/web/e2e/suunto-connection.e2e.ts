import { expect, test } from "e2e";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("connects Suunto, then disconnects after confirming", async ({
  app,
  screen,
}) => {
  await app.open("/suunto/connect");

  await expect(screen.getByRole("status")).toContainText(
    "Suunto is connected."
  );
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
