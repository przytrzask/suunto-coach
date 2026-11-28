// @effect-diagnostics-next-line nodeBuiltinImport:off -- e2e test bodies are Promises outside Effect, and the download is a file on the runner.
import { readFile } from "node:fs/promises";

import { describe, test } from "@e2e-dev/web";
import { expect } from "e2e";

import { chatToPlan } from "./coach-chat.js";
import { signIn } from "./sign-in.js";

const CENTRAL_HEADER = 0x02_01_4b_50;

const END_OF_CENTRAL_DIRECTORY_SIZE = 22;

const DATED_FIT_NAME = /^\d{4}-\d{2}-\d{2} [ -~]+\.fit$/u;

const SESSION_LINK = /^Download .+ on \d{4}-\d{2}-\d{2} as a FIT workout$/u;

const isFit = (bytes: Uint8Array) =>
  new TextDecoder().decode(bytes.subarray(8, 12)) === ".FIT";

const zipEntries = (zip: Uint8Array) => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - END_OF_CENTRAL_DIRECTORY_SIZE;
  const count = view.getUint16(end + 10, true);
  const entries: { readonly name: string; readonly bytes: Uint8Array }[] = [];
  let cursor = view.getUint32(end + 16, true);

  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(cursor, true)).toBe(CENTRAL_HEADER);

    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const offset = view.getUint32(cursor + 42, true);

    const name = new TextDecoder().decode(
      zip.subarray(cursor + 46, cursor + 46 + nameLength)
    );

    const start = offset + 30 + nameLength;

    entries.push({ bytes: zip.subarray(start, start + size), name });
    cursor += 46 + nameLength;
  }

  return entries;
};

describe("plan download", () => {
  // @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
  test("downloads a drafted plan as a ZIP of dated FIT workouts, and one session as a .fit file", async ({
    app,
    browser,
    screen,
  }) => {
    await app.clearState();
    await signIn(app, screen, "download@example.com");
    await app.open("/suunto/connect");
    await chatToPlan(screen);
    await screen.getByRole("button", { name: "View plan" }).click();

    const planLink = screen.getByRole("link", { name: "Download plan (.zip)" });
    const sessionLinks = screen.getByRole("link", { name: SESSION_LINK });

    await expect(planLink).toBeVisible();

    const sessionCount = await sessionLinks.count();
    const archive = await browser.waitForDownload(() => planLink.click());

    const workout = await browser.waitForDownload(() =>
      sessionLinks.first().click()
    );

    const entries = zipEntries(
      new Uint8Array(await readFile(archive.absolutePath))
    );

    const fit = new Uint8Array(await readFile(workout.absolutePath));

    expect(archive.suggestedFilename).toMatch(/\.zip$/u);
    expect(sessionCount).toBeGreaterThan(0);
    expect(entries).toHaveLength(sessionCount);
    expect(entries.every((entry) => DATED_FIT_NAME.test(entry.name))).toBe(
      true
    );
    expect(entries.every((entry) => isFit(entry.bytes))).toBe(true);
    expect(workout.suggestedFilename).toMatch(DATED_FIT_NAME);
    expect(isFit(fit)).toBe(true);
    expect(entries.map((entry) => entry.name)).toContain(
      workout.suggestedFilename
    );
  });

  // @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
  test("sends a signed-out download back to the home page", async ({
    app,
    browser,
  }) => {
    await app.clearState();
    await app.open(
      "/plans/3f1b5c9e-8d2a-4c47-9b1e-2a6f0c7d4e18/sessions/0b0f2c1e-3a4d-4e5f-8a9b-0c1d2e3f4a5b.fit"
    );

    await expect(browser).toHaveURL("/");
  });
});
