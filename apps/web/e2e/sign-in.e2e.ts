import { expect, test } from "e2e";

import { readDevLink, signIn } from "./sign-in.js";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("signs in with an emailed link, then signs out", async ({
  app,
  screen,
}) => {
  const email = "runner@example.com";

  await app.clearState();
  await signIn(app, screen, email);

  await expect(screen.getByText(email)).toBeVisible();
  await expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();

  await screen.getByRole("button", { name: "Sign out" }).click();

  await expect(screen.getByRole("status")).toContainText("You're signed out.");
  await expect(screen.getByRole("textbox", { name: "Email" })).toBeVisible();

  await app.open(await readDevLink(app, screen, email));

  await expect(screen.getByRole("status")).toContainText(
    "expired or was already used"
  );
});
