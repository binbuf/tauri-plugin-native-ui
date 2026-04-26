---
status: draft
---

# 00 — Overview

## What this plugin is

`tauri-plugin-native-ui` is a Tauri 2 plugin plus a small monorepo of JS packages that helps Tauri apps look and feel native on macOS, Windows, and (Adwaita) Linux. Its framing is **"OS-flavored shadcn for Tauri 2"**: the *window chrome is genuinely native* (real `NSMenu`, real DWM frame, real GTK header bar where applicable) and *everything inside the window* is an open-source design system with platform-detected tokens and skins.

We deliberately *do not* try to mimic native widgets in HTML pixel-for-pixel. The 15-year industry record on that approach is unanimous (`react-desktop`, Photon, `react-photonkit`, `custom-electron-titlebar`, `angular-desktop-ui`): chasing the uncanny valley loses, chasing a flavored-but-honest design system wins. See [14-risks.md](./14-risks.md) for the abandonment graveyard.

## Why this plugin exists

The Tauri ecosystem has the right primitives — `tauri::menu`, `tauri::tray`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-notification`, `window-vibrancy`, `objc2`, the `windows` crate — but they don't compose into a coherent native experience without significant integration glue. Several plugins try to fill the gap (`tauri-controls`, `tauri-plugin-decorum`, `tauri-plugin-trafficlights-positioner`) and most are stagnant or in maintenance mode.

The opening this plugin fills is **coordination**:

1. The two-mode chrome contract (native default vs custom opt-in) — see [06-chrome-modes.md](./06-chrome-modes.md).
2. Cross-platform behavioral smoothing where Tauri stops short — Win 11 Snap Layouts hit-testing, dynamic macOS traffic-light re-positioning, custom-chrome menu bars on Win/Linux.
3. A token pipeline and theme/accent/contrast/reduced-motion subscription that maps OS settings to CSS variables.
4. A declarative menu/tray reconciler over `tauri::menu` and `tauri::tray` so consumers describe the menu as data, not imperative IPC.
5. An icon registry that runtime-resolves to system fonts (SF Symbols, Segoe Fluent Icons) when present and falls back to MIT/ISC-licensed sets we can ship.

Per [Justify plugin value-add over raw Tauri API]: every feature must name the concrete gap it fills before being added. If Tauri already does it, we delegate. If we'd be re-wrapping for the sake of re-wrapping, we don't.

## Audience

- Tauri 2 app developers who want a native-flavored UX without writing platform-specific Rust code or HTML title-bar boilerplate.
- React 18.3+/19 frontends in v1. Svelte 5 frontends in v2.x or community-maintained.

## MVP definition (v0.x)

Per [docs/start/02-Research.md](../start/02-Research.md), MVP is **chrome-only plus the foundations needed to extend to v1.0 components**:

| Surface                                             | Status in MVP                                                      |
|-----------------------------------------------------|--------------------------------------------------------------------|
| Rust plugin: `platform.info`                        | Required                                                           |
| Rust plugin: `theme.subscribe` (theme/accent/contrast/reduced-motion) | Required                                          |
| Rust plugin: `chrome.applyTitleBar`                 | Required (macOS overlay + Win native)                              |
| Rust plugin: `chrome.applyBackdrop`                 | Required (Mica/Acrylic/vibrancy + App-Store-safe CSS fallback)     |
| Rust plugin: `chrome.setCaptionButtonRects`         | Required (Win 11 Snap Layouts)                                     |
| Rust plugin: declarative menu reconciler            | Required                                                           |
| Rust plugin: declarative tray reconciler            | Required                                                           |
| `@native-ui/tokens`                                 | Required (light/dark, accent, motion, typography, per-platform)    |
| `@native-ui/icons`                                  | Required (Lucide + Fluent + Phosphor + runtime detection)          |
| `@native-ui/tauri`                                  | Required (invoke wrappers + event subscriptions)                   |
| `@native-ui/react` — bootstrap, hooks               | Required                                                           |
| `@native-ui/react` — `<Titlebar>`, `<WindowControls>`, `<TrafficLights>`, `<DragRegion>`, `<MenuBar>` | Required (custom chrome only) |
| `examples/kitchen-sink-react`                       | Required                                                           |
| Linux Adwaita                                       | Scaffolded; "best-effort" tag, tracked for v1.1                    |
| Svelte adapter                                      | Out of MVP                                                         |
| Full v1.0 component catalog (sidebar/sheets/etc.)   | Out of MVP — see [10-components.md](./10-components.md)            |
| Mini apps (Calendar, Contacts, Calculator, Music, NotePad) | Out of MVP                                                  |

## Non-goals

The plugin **does not**:

1. **Re-wrap Tauri APIs that already work.** No re-wrapping `set_menu`, `event_listen`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-notification`, `@tauri-apps/plugin-fs`, `@tauri-apps/plugin-store`, `@tauri-apps/plugin-sql`, `@tauri-apps/plugin-clipboard-manager`, `@tauri-apps/plugin-global-shortcut`, `@tauri-apps/plugin-window-state`, `@tauri-apps/plugin-updater`, `@tauri-apps/plugin-opener`, etc. Consumers use these plugins directly alongside ours.
2. **Mimic native widgets in HTML pixel-for-pixel.** No HTML facsimile of an `NSPopover` or `Combobox` flyout that VoiceOver/Narrator can't tell from real native. See [11-accessibility.md](./11-accessibility.md).
3. **Provide a runtime platform-override for "skin testing".** Per the saved guidance "Two chrome modes, no skin tool": there is no UI to flip `data-platform` at runtime. The only platform overrides exist as a per-subtree dev tool (Icons docs page) and Playwright visual snapshots across a real OS matrix.
4. **Support every Linux DE.** Adwaita-first, KDE-tolerated (we leave SSD intact), others best-effort. We will not draw a fake KWin titlebar.
5. **Bundle proprietary fonts/icons.** SF Pro / SF Symbols / Segoe UI Variable / Segoe Fluent Icons are runtime-detected only; bundled fallbacks are MIT/ISC/OFL. See [09-icons.md](./09-icons.md) and [risks.md](./14-risks.md#risk-7).
6. **Ship `macOSPrivateApi: true` by default.** It is opt-in per feature with a build-time warning, because it makes apps Mac-App-Store-ineligible. The plugin ships a CSS `backdrop-filter` "safe mode" path. See [03-platform-macos.md](./03-platform-macos.md).

## Two-chrome-mode contract

This is the central design decision. The plugin exposes:

```ts
import { bootstrap } from "@native-ui/react";

bootstrap({ chrome: "native" }); // default — Tauri keeps decorations: true; OS draws everything
bootstrap({ chrome: "custom" }); // opt-in     — decorations: false; plugin draws titlebar/buttons
```

- In **native** mode `<Titlebar />`, `<WindowControls />`, `<TrafficLights />`, `<MenuBar />` all return `null`. The OS paints them.
- In **custom** mode the same components render the appropriate platform skin and the plugin's Rust side calls `chrome.applyTitleBar`/`chrome.setCaptionButtonRects` to make Snap, drag, double-click-maximize, etc. behave correctly.
- A library that promises "native look and feel" cannot also let you render a macOS titlebar on Windows. **There is no runtime override**; both modes are first-class and decided once at app boot.

See [06-chrome-modes.md](./06-chrome-modes.md) for the full contract and component decision matrix.

## Platform support matrix

| Platform                          | MVP                                | v1.0                                | Notes                                                       |
|-----------------------------------|------------------------------------|-------------------------------------|-------------------------------------------------------------|
| macOS 13+ (Ventura through Tahoe) | ✅ full                            | ✅ full                             | objc2; Liquid Glass on 26+ via `NSGlassEffectView`          |
| Windows 10 22H2+, Windows 11 22H2+ | ✅ full                            | ✅ full                             | DWM Mica only on Win 11; Win 10 uses Acrylic fallback        |
| Linux GNOME / Pantheon / Cinnamon (Adwaita) | scaffold only             | ✅                                  | `XDG_CURRENT_DESKTOP` detect; ashpd portals                  |
| Linux KDE / Plasma                | scaffold only                      | tolerated                           | SSD intact; we don't fake KWin titlebar                      |
| Other Linux DEs                   | —                                  | best-effort                         | Defaults to Adwaita-light                                    |

## Key technical choices

- **Rust 2021** with `objc2 0.6+` / `objc2-app-kit 0.3+` for macOS, `windows 0.x` crate for Windows, `gtk` / `ashpd` / `zbus` for Linux.
- **Tauri 2.4+** as the host framework. Pin `links = "tauri-plugin-native-ui"` in Cargo.toml so the permissions system finds the manifest at consumer build time.
- **TypeScript 5.6+**, **Vite 5.4+**, **Tailwind CSS 4.1** (`@theme`), **Biome 1.9.4** for lint/format.
- **Style Dictionary 4** for token build (W3C DTCG → CSS variables + JS objects).
- **Zag.js** state machines for headless component behavior in v1 component work (so React + Svelte adapters share semantics). MVP doesn't ship components beyond chrome, but the architecture sets this up.
- **Vitest 2.1+** + **Vitest Browser Mode** + **Playwright 1.48+** + **Lost Pixel OSS** for visual regression + **`@axe-core/playwright`**.
- **Changesets** linked across `@native-ui/*` for unified JS versioning, with a polyglot sync that mirrors the version into `Cargo.toml` for the Rust crate.
- **Starlight on Astro** for the docs site.

## Sequencing strategy (release plan)

| Release | Surface                                                                                          |
|---------|--------------------------------------------------------------------------------------------------|
| v0.x    | Chrome-only: titlebar + traffic lights + Mica/vibrancy + declarative menu/tray + theme + tokens + icons. React adapter, macOS + Windows. **This is MVP.** |
| v1.0    | ~15 components (status bar, sidebar, sheets, panes, toasts, tooltips, context menus, popups, toolbar, progress, spinners, badges, tree, list, color pickers). Linux Adwaita. Kitchen-sink with full component gallery, third-party plugin showcase, and mini-app launcher. Five mini apps: Calendar, Calculator, Contacts, Music Player, NotePad. Each demonstrates a distinct `tauri-apps/plugins-workspace` integration. See [15-mini-apps.md](./15-mini-apps.md). |
| v2.0    | Svelte adapter (or community-maintained), remaining components, full mini-app set, KDE/Breeze graceful fallback. |

This sequencing is what gives the plugin a real chance of surviving past 24 months without burning out the maintainer.

## Open questions

- Final package naming: `@native-ui/*` (assumed in this design) vs the saved-memory observation of `@native-ui/ui/<framework>/...` paths from a prior iteration. The split-package layout is the assumption here; revisit during [01-architecture.md](./01-architecture.md) review.
- Whether to upstream the Win 11 Snap Layouts subclass to `tao` once it lands, or keep it plugin-side.
- Whether `@native-ui/core` and `@native-ui/tauri` should merge into one package now or after Svelte arrives.
