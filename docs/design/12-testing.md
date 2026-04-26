---
status: draft
---

# 12 — Testing

## Surfaces

| Surface              | Tool                                                                  | Purpose                                                       |
|----------------------|-----------------------------------------------------------------------|---------------------------------------------------------------|
| Unit (logic)         | Vitest 2.1+ with `happy-dom` default, `jsdom` per-file override       | Pure functions, hooks, reconcilers                            |
| Unit (DOM/CSS)       | Vitest **Browser Mode** with Playwright provider                      | `:hover`, `:focus-visible`, real CSS                          |
| Component / e2e      | Playwright 1.48+ against `examples/kitchen-sink-react`                | User flows, keyboard, screen reader hooks                     |
| Visual regression    | Lost Pixel OSS                                                        | Per-component states across macOS/Win/Linux runners            |
| Accessibility        | `@axe-core/playwright`, `locator.ariaSnapshot()`                       | WCAG AA + structural a11y-tree regressions                    |
| Rust unit            | `cargo test`                                                          | Reconciler diff logic, error mapping                          |
| Rust benchmarks      | Iai (CI), Criterion (self-hosted)                                     | Theme detection cold-start, IPC serde, color-space conversions |

## Unit test layout

```
packages/<package>/
├── src/
│   ├── feature.ts
│   └── feature.test.ts          # co-located
├── vitest.config.ts             # extends ../../vitest.workspace.ts
└── ...
```

Workspace config in `vitest.workspace.ts`:

```ts
import { defineWorkspace } from "vitest/config";

export default defineWorkspace([
  "packages/tokens",
  "packages/tauri-bindings",
  "packages/react",
  "packages/icons",
  "packages/core",
  // Browser-mode-only project for visual/CSS-dependent tests:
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

Critical caveat: **neither happy-dom nor jsdom executes real CSS**, so `:hover` and `:focus-visible` style assertions are unreliable in those environments. Tests that assert on hover/focus styles must use `*.browser.test.tsx` and run under Vitest Browser Mode.

## What to test where

| Type                                  | Layer                                | Examples                                                  |
|---------------------------------------|--------------------------------------|-----------------------------------------------------------|
| Pure logic (reconciler diff, color math) | Vitest happy-dom unit             | `reconcileMenu(prev, next)` produces minimal mutations    |
| Hook return values                    | Vitest jsdom (for accessibility-tree) | `useTheme()` returns `'dark'` after event                 |
| `:hover` / `:focus-visible` styling   | Vitest Browser Mode                  | `<TrafficLights>` shows hover ring on `:hover`            |
| Keyboard interaction                  | Vitest Browser Mode + `user-event`   | Esc closes `<MenuBar>` flyout                             |
| ARIA structure                        | Playwright `ariaSnapshot()`          | `<MenuBar>` exposes correct `menubar`/`menuitem` tree     |
| Visual                                | Playwright + Lost Pixel              | Titlebar in dark/light × native/custom × per-platform     |
| End-to-end OS-specific                | Playwright + GitHub Actions matrix   | Win 11 Snap flyout appears; macOS traffic lights re-position on theme change |
| IPC reconciler perf                   | Criterion (Rust) + `performance.measure` (JS) | Menu mutation under 16ms                          |

## Visual regression: Lost Pixel

Why not Chromatic: free tier (5K snapshots/month, Chrome only) is too narrow for three-OS coverage; paid plans ($149–$649/mo) are unjustified for an OSS plugin without funding.

Why not Argos: cheaper paid alternative, defer to it if Lost Pixel becomes painful.

```ts
// lostpixel.config.ts
export const config: CustomProjectConfig = {
  pageShots: {
    pages: [
      { path: "/", name: "kitchen-sink-home" },
      { path: "/icons", name: "icons-page" },
      { path: "/chrome/native", name: "chrome-native" },
      { path: "/chrome/custom", name: "chrome-custom" },
      { path: "/menu", name: "menu-bar-flyout" },
      { path: "/tray", name: "tray-icons" },
      { path: "/theme/light", name: "theme-light" },
      { path: "/theme/dark", name: "theme-dark" },
    ],
    baseUrl: "http://localhost:1420",
  },
  setPathsViewports: [
    { width: 800, height: 600 },
    { width: 1280, height: 800 },
  ],
  generateOnly: false,
  threshold: 0.001,        // 0.1% pixel diff allowed
};
```

Cap visual coverage to **component states** (~50–100 baselines), not full pages. The kitchen-sink stitches together component states on dedicated routes (`/states/titlebar`, `/states/buttons`, `/states/menu`, etc.).

Disable animations during snapshot capture:

```ts
// playwright fixture
page.addStyleTag({ content: `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
` });
```

Baselines live under `lost-pixel/baseline/`. Regenerate via the `release/baselines` GitHub Actions workflow (manual trigger). Per-OS subdirectories so a Linux change doesn't break macOS baselines.

## CI matrix

```yaml
# .github/workflows/ci.yml (sketch)
strategy:
  matrix:
    os: [ubuntu-latest, macos-latest, windows-latest]
    node: [20]
    rust: [stable]
runs-on: ${{ matrix.os }}
steps:
  - uses: actions/checkout@v4
  - uses: pnpm/action-setup@v3
  - uses: actions/setup-node@v4
    with: { node-version: ${{ matrix.node }}, cache: 'pnpm' }
  - uses: dtolnay/rust-toolchain@stable
  - uses: Swatinem/rust-cache@v2
  - name: Linux deps
    if: matrix.os == 'ubuntu-latest'
    run: sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev libayatana-appindicator3-dev librsvg2-dev
  - run: pnpm install --frozen-lockfile
  - run: pnpm biome check
  - run: pnpm typecheck
  - run: pnpm test  # vitest workspace
  - run: cargo test --workspace
  - run: cargo clippy --workspace -- -D warnings
  - name: Build kitchen-sink
    run: pnpm --filter kitchen-sink-react build
  - name: Playwright tests
    run: pnpm --filter kitchen-sink-react test:e2e
  - name: Lost Pixel
    uses: lost-pixel/lost-pixel@v3.x
    env:
      LOST_PIXEL_PROJECT_ID: ${{ secrets.LOST_PIXEL_PROJECT_ID }}
```

Linux deps are the canonical Tauri 2 set. Pin major versions in the action.

## Accessibility automation

```ts
// e2e/a11y.spec.ts
test("kitchen-sink home has no axe violations", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
```

Repeat per page. Failures block PR merge.

`locator.ariaSnapshot()` (Playwright 1.49+) is used to lock a11y-tree structure for chrome and menu bar:

```ts
test("MenuBar exposes correct ARIA tree", async ({ page }) => {
  await page.goto("/menu");
  await expect(page.getByRole("menubar")).toMatchAriaSnapshot();
});
```

The snapshot file is checked in; review on PR.

## Rust benchmarks

**Use Iai by default**, Criterion for self-hosted.

Reasoning: Criterion's 5% default threshold is too tight under cloud CI noise — false positives flood your PR pipeline. Iai is instruction-counting (deterministic under virtualization) and pairs well with shared GitHub runners. Reserve Criterion for self-hosted Linux runs where you want trend analysis with 10–15% PR-blocking thresholds.

What to bench:

- `theme_detect_cold_start` — target sub-100µs on macOS objc2 read.
- `chrome_apply_titlebar_warm` — repeated calls, target sub-1ms.
- `menu_reconcile_50_items` — diff a 50-item menu update; target sub-2ms (so JS-side total under 16ms one frame).
- `caption_button_rect_serde` — IPC roundtrip cost (Rust side only).
- `color_oklch_to_srgb` — only if the tokens build needs it; current tokens use sRGB throughout.

Don't bench anything that crosses the WebView boundary in Rust — measure end-to-end with `performance.mark` / `performance.measure` in JS. Cross-boundary times are dominated by IPC, not Rust.

## Tauri-specific testing concerns

- Tests that need actual Tauri runtime (window creation, native menu mutation) run via Playwright against the kitchen-sink build. Vitest does not load Tauri.
- For pure-Rust testing of the reconciler, use `tauri::test::mock_app()` so we don't spin a real WebView.
- Playwright runs the kitchen-sink in dev mode (`pnpm tauri dev`) so we get real native chrome.

## Profile and telemetry

The kitchen-sink includes a `?profile=1` query param that:

- Logs `performance.measure` boundaries for `bootstrap()`, `chrome.applyTitleBar`, theme subscription roundtrip, menu apply roundtrip.
- Outputs to `console.table` on `Ctrl+Shift+P` keystroke.

CI runs perf budget checks for these boundaries:

| Operation                     | Budget       |
|-------------------------------|--------------|
| `bootstrap()` total           | <30ms        |
| `chrome.applyTitleBar` round  | <8ms         |
| `chrome.applyBackdrop` round  | <12ms        |
| Theme change → DOM repaint    | <40ms        |
| Menu reconcile (50 items)     | <16ms        |

Failed budgets block release, not PR merge.

## Open questions

- Whether to use Storybook for component dev (in v1.0) — yes, but with `@storybook/test-runner` so e2e/a11y can run in Storybook context too.
- Whether to use `tsc-alpha` / `tshy` for type-checking. Stick with `tsc` for MVP.
