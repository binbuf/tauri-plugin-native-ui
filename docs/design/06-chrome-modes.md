---
status: draft
---

# 06 — Chrome Modes

This is the central design contract of the plugin. It governs how every component, hook, and command behaves. Read [00-overview.md § Two-chrome-mode contract](./00-overview.md#two-chrome-mode-contract) first.

## Contract

The plugin exposes exactly two chrome modes:

```ts
import { bootstrap } from "@native-ui/react";

bootstrap({ chrome: "native" }); // default
bootstrap({ chrome: "custom" });
```

The mode is **decided once at app boot** and **cannot change at runtime**. There is no UI to flip `data-platform` or to override the platform. (Per saved guidance "Two chrome modes, no skin tool".)

`bootstrap()` does three things:
1. Stores the chosen mode in module state and exposes it via `getChromeMode()`.
2. Stores the detected platform in module state and exposes it via `getPlatform()`. Sets `<html data-platform="...">`.
3. In `chrome: 'custom'` mode, asserts that `tauri.conf.json` has the corresponding window with `decorations: false` and `transparent: true` (when vibrancy is requested). It does not mutate the config; it asserts and errors loudly if mismatched.

```ts
// Sketch — packages/react/src/bootstrap.ts
let chromeMode: "native" | "custom" = "native";
let platform: "macos" | "windows" | "linux" = "macos";

export async function bootstrap(opts: { chrome?: "native" | "custom" } = {}) {
  chromeMode = opts.chrome ?? "native";
  const info = await platformInfo();
  platform = info.os;
  document.documentElement.dataset.platform = platform;
  document.documentElement.dataset.chromeMode = chromeMode;
  if (chromeMode === "custom" && info.hasNativeDecorations) {
    throw new Error(
      "[native-ui] chrome: 'custom' requires `decorations: false` " +
        "in tauri.conf.json for the active window."
    );
  }
  // Subscribe to theme/accent/contrast/reduced-motion etc.
  // (See 08-theming.md.)
}
export const getChromeMode = () => chromeMode;
export const getPlatform = () => platform;
```

Both modes are first-class. Don't silently regress one in favor of the other. The README's Quick Start shows both recipes.

## Component decision matrix

| Component         | `chrome: 'native'`                                | `chrome: 'custom'`                                                |
|-------------------|---------------------------------------------------|-------------------------------------------------------------------|
| `<Titlebar>`      | renders `null`                                    | renders the platform-skinned titlebar                             |
| `<WindowControls>` | renders `null`                                   | renders the appropriate caption-button cluster (Win min/max/close, macOS traffic lights, GNOME header buttons) |
| `<TrafficLights>` | renders `null`                                    | macOS-only, renders if `chrome=custom` AND `platform=macos`. Otherwise `null` |
| `<DragRegion>`    | renders `null`                                    | renders the absolutely-positioned drag-only `<div>` (Issue #9901 workaround) |
| `<MenuBar>`       | renders `null` on macOS<br>renders `null` on others (OS draws menu) | renders `null` on macOS (global menu only)<br>renders HTML menu bar on Win/Linux |

On macOS, the global menu bar is **always** rendered by `NSApplication`. There is no HTML alternative. `<MenuBar>` always returns `null` on macOS regardless of chrome mode. The plugin still owns the menu via the [declarative reconciler](./07-menu-and-tray.md).

## When to use each mode

### `chrome: 'native'` (default)

Pick this if the app:

- Does not need brand chrome (custom titlebar artwork, app-specific tabs in titlebar, integrated command palette).
- Wants minimum maintenance for OS major-version changes (macOS 26 Liquid Glass, Win 11 22H2 backdrop changes).
- Targets the Mac App Store (no `macOSPrivateApi` exposure surface).

### `chrome: 'custom'` (opt-in)

Pick this if the app:

- Has IDE-style tabs in the titlebar (VSCode, Zed-style).
- Has an integrated command palette/search/breadcrumbs in the titlebar (Linear, Slack, Discord patterns).
- Wants vibrancy/Mica/Acrylic full-window without OS-drawn titlebar interrupting the effect.
- Needs a custom menu bar on Win/Linux (see [07-menu-and-tray.md § custom chrome menu bar](./07-menu-and-tray.md#custom-chrome-menu-bar)).

The default is `'native'` because the maintenance and pitfall surface of `'custom'` is genuinely larger. Apps should choose `'custom'` only when the value is concrete.

## What `chrome.applyTitleBar` does in each mode

| Platform | `'native'` mode                                       | `'custom'` mode                                                              |
|----------|--------------------------------------------------------|------------------------------------------------------------------------------|
| macOS    | Applies `titleBarStyle: Overlay` + traffic-light inset; installs `NSWindowDelegate` for re-positioning | Same as native + asserts `decorations: false`, applies `transparent: true` if vibrancy is requested |
| Windows  | No-op (OS draws everything)                            | Subclasses HWND, installs `WM_NCCALCSIZE`/`WM_NCHITTEST` handlers, calls `DwmExtendFrameIntoClientArea` |
| Linux    | No-op                                                  | On CSD-friendly DEs: `gtk_window.set_titlebar(None)`. On KDE: no-op (SSD intact). |

`chrome.applyTitleBar` is **idempotent** — calling it multiple times applies the latest config and replaces previous state. Used internally by `bootstrap()` and re-exported as a low-level API for runtime branching.

## What `chrome.applyBackdrop` does in each mode

`chrome.applyBackdrop` does **not** require `chrome: 'custom'` — vibrancy can be applied to a native-chrome window too (and looks great on macOS). The mode only governs *who paints the titlebar*, not *who paints the window background*.

| Platform | Behavior                                                                                                                |
|----------|-------------------------------------------------------------------------------------------------------------------------|
| macOS    | If safe-mode off: applies `NSVisualEffectMaterial` via `window-vibrancy`. If safe-mode on: applies CSS `backdrop-filter` class. |
| Windows  | If Win 11 22H2+: `DwmSetWindowAttribute(DWMWA_SYSTEMBACKDROP_TYPE, ...)`. If 22H2 pre-22523: legacy `DWMWA_MICA_EFFECT`. If Win 10: returns `{ applied: 'css-fallback' }` (CSS approximation only). |
| Linux    | No-op in MVP (returns `{ applied: 'noop', reason: 'linux best-effort' }`). KDE blur is a v1.x consideration.            |

The TS return type is `{ applied: 'native' | 'css-fallback' | 'noop' }` so consumers can branch (e.g., disable an animation that only makes sense over real vibrancy).

## Failure modes

### `bootstrap({ chrome: 'custom' })` with `decorations: true`

```ts
throw new Error(
  "[native-ui] chrome: 'custom' requires `decorations: false` in tauri.conf.json"
);
```

Loud, early, fatal. Custom chrome with decorations on is the worst possible state — both an HTML titlebar and an OS titlebar render.

### `bootstrap({ chrome: 'native' })` with `decorations: false`

Less catastrophic but still wrong: no chrome at all. Emit a `console.warn` but don't throw, in case the consumer is using a custom non-plugin chrome.

### Calling a `<TrafficLights>` component on Windows

In `'custom'` mode, `<TrafficLights>` checks `getPlatform() === 'macos'` and returns `null` otherwise. Don't error — it's a valid composition (e.g., a kitchen-sink that conditionally renders).

### Subscribing to `native-ui://caption-hover` in `'native'` mode

The Rust side does not subclass the HWND in `'native'` mode and the event is never emitted. JS subscribers see no events. Don't error; this is correct behavior.

## Per-window scope (advanced)

For multi-window apps, `bootstrap()` applies to the *current* window. `chrome.applyTitleBar` and `chrome.applyBackdrop` accept an optional `{ label?: string }` selector. Mixing modes per window is supported:

```ts
// Main window: custom chrome with vibrancy
await chromeApplyTitleBar({ label: "main", style: "custom", inset: { x: 19, y: 24 } });
await chromeApplyBackdrop({ label: "main", type: "vibrancy", material: "sidebar" });

// Settings window: native chrome
await chromeApplyTitleBar({ label: "settings", style: "native" });
```

`getChromeMode()` is per-window in this advanced API. The hook `useChromeMode(window?)` accepts a window label; the global `bootstrap()` only sets the *current* window's default. We don't fight this — multi-window apps with mixed modes is a real, valid use case.

## Migration & compatibility

If a future Tauri release adds first-class native traffic-light positioning (Tauri Issue #13790) or first-class Win 11 Snap Layouts (Tauri Issue #4531), the plugin **consumes the new API rather than competes with it**:

1. Detect via `tauri::version()` at compile time and feature-gate the legacy paths under `cfg(feature = "tauri-pre-2-7")` (or whichever version lands the change).
2. The TS surface stays the same — `chrome.applyTitleBar` and `chrome.setCaptionButtonRects` continue to be the public commands.
3. Internally we delegate to Tauri's API and skip our own subclass / objc2 paths.

This is the [Risk 9 — Tauri core absorbs your features](./14-risks.md#risk-9-tauri-core-absorbs-features) mitigation.

## Open questions

- Whether `bootstrap()` should be sync (just set state) or async (block on `platformInfo()`). Current sketch: async, returning `Promise<void>`. React adapter awaits before rendering.
- Whether `getChromeMode()` should return `'native' | 'custom' | 'unknown'` for "called before bootstrap" (vs throwing). Current: returns the default `'native'` and the React hook detects this via a separate `useNativeUiReady` hook.
