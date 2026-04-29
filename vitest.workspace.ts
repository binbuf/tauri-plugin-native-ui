import { defineWorkspace } from "vitest/config";

export default defineWorkspace([
  "packages/tokens",
  "packages/tauri-bindings",
  "packages/react",
  "packages/icons",
  "packages/core",
  {
    extends: "./vitest.shared.config.ts",
    test: {
      name: "browser",
      include: ["packages/**/*.browser.test.{ts,tsx}"],
      browser: {
        enabled: true,
        provider: "playwright",
        instances: [{ browser: "chromium" }],
      },
    },
  },
]);
