import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";

export default {
  targets: [
    {
      app: {
        command: {
          args: [
            "exec",
            "vite",
            "dev",
            "--host",
            "127.0.0.1",
            "--port",
            "{port}",
            "--strictPort",
          ],
          executable: "pnpm",
          log: ".e2e/logs/app.log",
        },
        url: "http://127.0.0.1:0",
      },
      engine: web(),
      name: "web",
    },
  ],
  tests: "e2e/**/*.e2e.ts",
} satisfies E2EConfig;
