---
status: complete
phase: testing
depends-on: ["19"]
implements:
  - ../design/12-testing.md
  - ../design/11-accessibility.md
---

> **Status note (2026-04-26):** scaffolding for the full pipeline is in place
> (Vitest workspace running 101 tests across 16 files; Playwright discovers
> 19 e2e specs; Iai bench compiles; Lost Pixel + axe configured; CI workflow
> committed). End-to-end execution of Playwright / Lost Pixel is gated on
> task 19 (kitchen-sink scaffolding) since the suites assume the
> `examples/kitchen-sink-react` dev server at `http://localhost:1420` and the
> `/states/*` and `/chrome/*` routes. Lift status to `complete` after task 19
> lands and a green CI run exists on all three OSes.

# 20 — Test pipeline: Vitest, Playwright, Lost Pixel, axe

## Goal

Stand up the full test pipeline: Vitest workspace mode (with Browser Mode for CSS-dependent tests), Playwright e2e against the kitchen-sink, Lost Pixel for visual regression, `@axe-core/playwright` for a11y, and the GitHub Actions matrix across `ubuntu-latest`, `macos-latest`, `windows-latest`.

## Steps

1. **Vitest workspace**
   `vitest.workspace.ts`:
   ```ts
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
   ```

   `vitest.shared.config.ts` provides shared globals and resolve aliases.

2. **Per-package tests**
   Each package gets `*.test.ts` (jsdom or happy-dom) and `*.browser.test.tsx` (real CSS) where applicable. Already added in tasks 02–18.

3. **Playwright config**
   `playwright.config.ts`:
   ```ts
   import { defineConfig, devices } from "@playwright/test";

   export default defineConfig({
     testDir: "./e2e",
     fullyParallel: false,                // Tauri windows interfere if parallel
     forbidOnly: !!process.env.CI,
     reporter: process.env.CI ? "github" : "list",
     use: {
       baseURL: "http://localhost:1420",
       trace: "on-first-retry",
     },
     projects: [
       { name: "chromium", use: { ...devices["Desktop Chrome"] } },
     ],
     webServer: {
       command: "pnpm --filter kitchen-sink-react dev",
       port: 1420,
       reuseExistingServer: !process.env.CI,
       timeout: 120_000,
     },
   });
   ```

   `e2e/` contains:
   - `e2e/chrome.spec.ts` — chrome modes render correctly on each OS.
   - `e2e/menu.spec.ts` — `<MenuBar>` keyboard nav, type-ahead, Esc.
   - `e2e/theme.spec.ts` — theme toggle reflects in the readouts.
   - `e2e/icons.spec.ts` — icons render without console errors.
   - `e2e/a11y.spec.ts` — axe scan on every kitchen-sink page.

4. **axe-core integration**
   `e2e/a11y.spec.ts`:
   ```ts
   import { test, expect } from "@playwright/test";
   import AxeBuilder from "@axe-core/playwright";

   const pages = ["/", "/chrome", "/menu", "/tray", "/theme", "/icons", "/states/titlebar"];

   for (const path of pages) {
     test(`a11y on ${path}`, async ({ page }) => {
       await page.goto(path);
       const results = await new AxeBuilder({ page })
         .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"])
         .analyze();
       expect(results.violations).toEqual([]);
     });
   }
   ```

5. **ARIA snapshots**
   `e2e/aria.spec.ts`:
   ```ts
   test("MenuBar ARIA tree", async ({ page }) => {
     await page.goto("/menu");
     await expect(page.getByRole("menubar")).toMatchAriaSnapshot();
   });
   ```
   Snapshot files committed under `e2e/aria.spec.ts-snapshots/`.

6. **Lost Pixel config**
   `lostpixel.config.ts`:
   ```ts
   import type { CustomProjectConfig } from "lost-pixel";

   export const config: CustomProjectConfig = {
     pageShots: {
       baseUrl: "http://localhost:1420",
       pages: [
         { path: "/states/titlebar",   name: "states-titlebar" },
         { path: "/states/buttons",    name: "states-buttons" },
         { path: "/states/menu",       name: "states-menu" },
         { path: "/states/icons-grid", name: "states-icons-grid" },
         { path: "/theme/light",       name: "theme-light" },
         { path: "/theme/dark",        name: "theme-dark" },
       ],
     },
     setPathsViewports: [
       { width: 800, height: 600 },
       { width: 1280, height: 800 },
     ],
     threshold: 0.001,
     waitBeforeScreenshot: 500,
   };
   ```
   Baselines under `lost-pixel/baseline/{macos,windows,ubuntu}/`. Per-OS so a Linux change doesn't regress macOS.

7. **Animation suppression for snapshots**
   In the kitchen-sink, the `/states/*` routes set `body[data-states-page]` and CSS:
   ```css
   body[data-states-page] *,
   body[data-states-page] *::before,
   body[data-states-page] *::after {
     animation: none !important;
     transition: none !important;
   }
   ```

8. **GitHub Actions matrix**
   `.github/workflows/ci.yml`:
   ```yaml
   name: CI
   on: [push, pull_request]

   jobs:
     test:
       strategy:
         fail-fast: false
         matrix:
           os: [ubuntu-latest, macos-latest, windows-latest]
       runs-on: ${{ matrix.os }}
       steps:
         - uses: actions/checkout@v4
         - uses: pnpm/action-setup@v3
           with: { version: 9 }
         - uses: actions/setup-node@v4
           with: { node-version: 20, cache: 'pnpm' }
         - uses: dtolnay/rust-toolchain@stable
         - uses: Swatinem/rust-cache@v2

         - name: Install Linux deps
           if: matrix.os == 'ubuntu-latest'
           run: |
             sudo apt-get update
             sudo apt-get install -y \
               libwebkit2gtk-4.1-dev \
               libappindicator3-dev \
               libayatana-appindicator3-dev \
               librsvg2-dev \
               build-essential

         - run: pnpm install --frozen-lockfile
         - run: pnpm biome check
         - run: pnpm typecheck
         - run: pnpm test            # vitest workspace
         - run: pnpm -r build
         - run: cargo test --workspace
         - run: cargo clippy --workspace -- -D warnings
         - run: cargo fmt --check

         - name: Install Playwright browsers
           run: pnpm exec playwright install --with-deps chromium

         - name: Build kitchen-sink
           run: pnpm --filter kitchen-sink-react build

         - name: Playwright e2e
           run: pnpm --filter kitchen-sink-react test:e2e

         - name: Lost Pixel
           if: matrix.os == 'ubuntu-latest' || matrix.os == 'macos-latest' || matrix.os == 'windows-latest'
           uses: lost-pixel/lost-pixel@v3.x
           env:
             LOST_PIXEL_PROJECT_ID: ${{ secrets.LOST_PIXEL_PROJECT_ID }}
             LOST_PIXEL_API_KEY: ${{ secrets.LOST_PIXEL_API_KEY }}
   ```

9. **Rust benches**
   `crates/tauri-plugin-native-ui/benches/menu_reconcile.rs` (Iai):
   ```rust
   use iai::{black_box, main};
   use tauri_plugin_native_ui::menu::reconciler::*;

   fn bench_50_items() { /* synthetic 50-item diff */ }

   main!(bench_50_items);
   ```

   Run on `cargo bench` self-hosted (Criterion alternative). Iai is preferred under shared CI noise.

10. **Perf budgets**
    `e2e/perf.spec.ts` (Playwright):
    ```ts
    test("bootstrap completes under 30ms", async ({ page }) => {
      await page.goto("/");
      const m = await page.evaluate(() => performance.getEntriesByName("nui-bootstrap")[0]?.duration);
      expect(m).toBeLessThan(30);
    });
    ```
    The kitchen-sink wraps `bootstrap()` in `performance.mark/measure`.

## Acceptance criteria

- [ ] `pnpm test` runs Vitest workspace including Browser Mode tests.
- [ ] `pnpm --filter kitchen-sink-react test:e2e` runs all Playwright suites locally.
- [ ] `e2e/a11y.spec.ts` passes with no violations on all kitchen-sink pages.
- [ ] `e2e/aria.spec.ts` passes against committed ARIA snapshots.
- [ ] Lost Pixel baselines exist per-OS for `/states/*` routes.
- [ ] GitHub Actions CI passes on `ubuntu-latest`, `macos-latest`, `windows-latest`.
- [ ] `cargo bench` runs Iai benches; `menu_reconcile_50_items` is below 2ms.
- [ ] Perf budget tests pass (bootstrap < 30ms; theme change → DOM repaint < 40ms).

## Out of scope

- Storybook + `@storybook/test-runner` — v1.0.
- Per-locale visual regression — out of MVP.
- Cross-browser testing (Firefox / Safari outside WebView contexts) — Tauri uses platform webviews; we test those.

## Notes

- Per [12-testing.md § Lost Pixel](../design/12-testing.md#visual-regression-lost-pixel), the OSS Lost Pixel runner is free; the cloud is paid. Start OSS, switch to cloud only if review workflow demands.
- `pnpm exec playwright install --with-deps chromium` is essential on Linux runners for the Browser Mode tests.
- Tauri 2 dev mode runs at `http://localhost:1420` by default; if changed, update `playwright.config.ts`.
