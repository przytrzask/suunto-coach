import type { App, Screen } from "e2e";
import { expect } from "e2e";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
export const readDevLink = async (app: App, screen: Screen, email: string) => {
  await app.open(`/dev/sign-in-link?email=${encodeURIComponent(email)}`);

  const link = await screen.getByText(/\/auth\/verify\?token=/u).textContent();

  expect(link).not.toBeNull();

  return link ?? "";
};

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner drives the browser through Promises.
export const signIn = async (app: App, screen: Screen, email: string) => {
  await app.open("/");
  await screen.getByRole("textbox", { name: "Email" }).fill(email);
  await screen.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(
    screen.getByRole("heading", { name: "Check your inbox" })
  ).toBeVisible();

  await app.open(await readDevLink(app, screen, email));

  await expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
};
