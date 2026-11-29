// @effect-diagnostics-next-line nodeBuiltinImport:off -- e2e test bodies are Promises outside Effect, and the download is a file on the runner.
import { readFile } from "node:fs/promises";

import { test } from "@e2e-dev/web";
import { expect } from "e2e";

import { PLAN_TIMEOUT, chatToPlan, checkInToNextBlock } from "./coach-chat.js";
import { signIn } from "./sign-in.js";

const END_OF_CENTRAL_DIRECTORY_SIZE = 22;

const zipNames = (zip: Uint8Array) => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - END_OF_CENTRAL_DIRECTORY_SIZE;
  const count = view.getUint16(end + 10, true);
  const names: string[] = [];
  let cursor = view.getUint32(end + 16, true);

  for (let index = 0; index < count; index += 1) {
    const nameLength = view.getUint16(cursor + 28, true);

    names.push(
      new TextDecoder().decode(
        zip.subarray(cursor + 46, cursor + 46 + nameLength)
      )
    );
    cursor += 46 + nameLength;
  }

  return names;
};

const BLOCK_TWO_STARTS = "2027-02-01";

// @effect-diagnostics-next-line asyncFunction:off -- the e2e runner calls test bodies as Promises.
test("plans the next block of the active plan after a chat check-in, and the download includes it", async ({
  app,
  browser,
  screen,
}) => {
  await app.clearState();
  await signIn(app, screen, "next-block@example.com");
  await app.open("/suunto/connect");
  await chatToPlan(screen);
  await screen.getByRole("button", { name: "View plan" }).click();
  await screen.getByRole("button", { name: "Start this plan" }).click();

  await screen.getByRole("button", { name: "Plan next block" }).click();
  await checkInToNextBlock(screen);

  await expect(screen.getByText(/Planning weeks 5–/u)).toBeVisible();
  await expect(screen.getByText(/^Week 5: /u)).toBeVisible({
    timeout: PLAN_TIMEOUT,
  });

  const sessionLinks = screen.getByRole("link", {
    name: /^Download .+ as a FIT workout$/u,
  });

  const sessionCount = await sessionLinks.count();

  const archive = await browser.waitForDownload(() =>
    screen.getByRole("link", { name: "Download plan (.zip)" }).click()
  );

  const names = zipNames(new Uint8Array(await readFile(archive.absolutePath)));

  expect(names).toHaveLength(sessionCount);
  expect(names.some((name) => name.slice(0, 10) >= BLOCK_TWO_STARTS)).toBe(
    true
  );
  await expect(screen.getByText(/Planning weeks/u)).toBeHidden();
});
