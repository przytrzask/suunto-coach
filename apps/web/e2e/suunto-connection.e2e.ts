import { expect, test } from "e2e";

import { signIn } from "./sign-in.js";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("connects Suunto, then disconnects after confirming", async ({
  app,
  screen,
}) => {
  await app.clearState();
  await signIn(app, screen, "suunto@example.com");
  await app.open("/suunto/connect");

  await expect(
    screen.getByText("Suunto connected", { exact: true })
  ).toBeVisible();
  await expect(screen.getByText("Suunto is connected.")).toBeHidden();
  await expect(
    screen.getByRole("textbox", { name: "Message the coach" })
  ).toBeVisible();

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
