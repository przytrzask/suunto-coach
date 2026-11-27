// @effect-diagnostics nodeBuiltinImport:off -- This test reads the emitted production bundles from disk.
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const dist = path.resolve(import.meta.dirname, "../dist");

const forbidden = [
  "Development coach only",
  "@rat-stack/web/DevSuunto",
  "dev-athlete",
  "Development sign-in link",
  "/dev/sign-in-link",
  "development-only-secret-for-the-memory-auth-store",
];

describe("production bundle", () => {
  it("ships no development backend, fake adapter, or dev athlete", () => {
    expect(
      existsSync(path.join(dist, "server/fetch.js")),
      "No production build in apps/web/dist. Fix: run `pnpm --filter @rat-stack/web build` first; turbo runs it before test."
    ).toBe(true);

    const files = globSync("**/*.js", { cwd: dist });

    expect(files.length).toBeGreaterThan(1);

    for (const file of files) {
      const source = readFileSync(path.join(dist, file), "utf-8");

      for (const needle of forbidden) {
        expect(source.includes(needle), `${file} contains ${needle}`).toBe(
          false
        );
      }
    }
  });

  it("serves the Rive runtime and mascot from our own origin", () => {
    const assets = globSync("client/assets/*", { cwd: dist });

    expect(
      assets.some((file) => file.endsWith(".wasm")),
      "No Rive WASM in dist/client/assets. Fix: import `@rive-app/canvas-lite/rive.wasm?url` in `src/client/coach/mascot-element.ts` and pass it to `RuntimeLoader.setWasmUrl`."
    ).toBe(true);
    expect(
      assets.some((file) => file.endsWith(".riv")),
      "No mascot .riv in dist/client/assets. Fix: publish `apps/web/rive/coach-mascot` and copy it to `src/assets/coach-mascot.riv`."
    ).toBe(true);
  });
});
