# MVP Tasks

Sequential tasks to bring `tauri-plugin-native-ui` to its MVP (v0.x chrome-only + foundations needed to extend to v1.0). Each task is self-contained: it cites the design docs it implements, lists its dependencies, has explicit acceptance criteria, and calls out scope boundaries.

## Reading order

Work the tasks in numeric order. Internal dependencies are documented in each task's **Depends on** section so a section may be skipped if its prerequisites are still in flight, but no task should be started before its prerequisites are complete.

## MVP scope

Per [00-overview.md](../design/00-overview.md), MVP delivers:

1. Rust plugin: platform info, theme/accent/contrast/reduced-motion subscription, `chrome.applyTitleBar`, `chrome.applyBackdrop`, declarative menu reconciler, declarative tray reconciler, `chrome.setCaptionButtonRects` for Win 11 Snap Layouts.
2. `@native-ui/tokens`: Style-Dictionary-built CSS variables for light/dark, accent palette, motion, typography, plus per-platform overrides. Tailwind 4 `@theme` integration.
3. `@native-ui/icons`: Lucide + Fluent UI System Icons + Phosphor with runtime resolution.
4. `@native-ui/tauri` (bindings): `invoke()` wrappers and event subscriptions over the Rust commands.
5. `@native-ui/react` (adapter): `bootstrap()`, hooks (`getPlatform`, `getChromeMode`, `useTheme`, `useAccent`), custom-chrome components (`<Titlebar>`, `<WindowControls>`, `<TrafficLights>`, `<DragRegion>`, `<MenuBar>`).
6. macOS + Windows fully supported. Linux Adwaita: scaffolded but tagged "best-effort" until v1.1.
7. `examples/kitchen-sink-react`: demonstrates both chrome modes, menu/tray reconciler, icon registry, theme subscription.
8. Test matrix on three OS runners with Lost Pixel visual regression and axe-core a11y.
9. Changesets-linked publishing pipeline + Starlight docs site.

Out of MVP (v0.x): Svelte adapter, full v1.0 component catalog (sidebar/sheets/panes/toasts/etc.), mini apps (tasks 23–27), KDE/SSD-aware Linux skin, View Transitions polish, Linux global menu dbusmenu registration (task 22 — v1.1).

v1.0 scope: tasks 23–27 (five mini apps) plus component implementations for Sidebar, Toolbar, Breadcrumbs, Slide-out sheets, Toasts, Tooltips, Context menus, Popups/popovers, Status bar, Resizable panes, Tree view, List view, Progress bars, Spinners, Badges, Color pickers. Linux Adwaita full support.

## Index

| #  | Task                                                                                              | Depends on   |
|----|---------------------------------------------------------------------------------------------------|--------------|
| 00 | [Monorepo scaffold](./00-monorepo-scaffold.md)                                                    | —            |
| 01 | [Build pipeline & lint/format](./01-build-pipeline.md)                                            | 00           |
| 02 | [Tokens package](./02-tokens-package.md)                                                          | 01           |
| 03 | [Rust plugin scaffold](./03-rust-plugin-scaffold.md)                                              | 00           |
| 04 | [Platform info command](./04-platform-info.md)                                                    | 03           |
| 05 | [Theme detection — macOS & Windows](./05-theme-detection.md)                                      | 04           |
| 06 | [System signal subscriptions](./06-signal-subscriptions.md)                                       | 05           |
| 07 | [`@native-ui/tauri` bindings package](./07-tauri-bindings-package.md)                             | 06           |
| 08 | [`@native-ui/react` adapter foundations](./08-react-adapter-foundations.md)                       | 07, 02       |
| 09 | [`chrome.applyTitleBar` — macOS native path](./09-titlebar-macos.md)                              | 04           |
| 10 | [`chrome.applyTitleBar` — Windows native path](./10-titlebar-windows.md)                          | 04           |
| 11 | [`chrome.applyBackdrop` — vibrancy / Mica / Acrylic](./11-applybackdrop.md)                       | 09, 10       |
| 12 | [macOS dynamic traffic-light re-positioning](./12-macos-traffic-light-delegate.md)                | 09           |
| 13 | [Custom-chrome React components](./13-custom-chrome-components.md)                                | 08, 09, 10   |
| 14 | [Win 11 Snap Layouts — HWND subclass + caption-button-rects](./14-windows-snap-layouts.md)        | 10, 13       |
| 15 | [Declarative menu reconciler](./15-menu-reconciler.md)                                            | 07, 08       |
| 16 | [Custom-chrome menu bar (Win/Linux)](./16-custom-chrome-menubar.md)                               | 13, 15       |
| 17 | [Declarative tray reconciler](./17-tray-reconciler.md)                                            | 15           |
| 18 | [`@native-ui/icons` package](./18-icons-package.md)                                               | 02, 08       |
| 19 | [Kitchen-sink Tauri example](./19-kitchen-sink-example.md)                                        | 11–18        |
| 20 | [Test pipeline: Vitest, Playwright, Lost Pixel, axe](./20-test-pipeline.md)                       | 19           |
| 21 | [Release pipeline: Changesets, polyglot sync, Starlight](./21-release-pipeline.md)                | 20           |
| 22 | [Linux global menu: dbusmenu registration](./22-linux-global-menu.md)                             | 04, 15, 16   |

## v1.0 Mini-app tasks

These tasks depend on task 19 (kitchen-sink) and task 20 (test pipeline). They can be executed in parallel with each other once those prerequisites are complete.

| # | Task | Depends on | Key plugin(s) |
|---|---|---|---|
| 23 | [Calendar mini app](./23-mini-app-calendar.md) | 19, 20 | tauri-plugin-notification, tauri-plugin-sql |
| 24 | [Calculator mini app](./24-mini-app-calculator.md) | 19, 20 | tauri-plugin-clipboard-manager |
| 25 | [Contacts mini app](./25-mini-app-contacts.md) | 19, 20 | tauri-plugin-dialog, tauri-plugin-sql |
| 26 | [Music Player mini app](./26-mini-app-music-player.md) | 19, 20 | tauri-plugin-global-shortcut, tauri-plugin-fs |
| 27 | [NotePad mini app](./27-mini-app-notepad.md) | 19, 20 | tauri-plugin-fs, tauri-plugin-dialog, tauri-plugin-opener |

All five mini apps also use `tauri-plugin-window-state` and `tauri-plugin-store`. See [15-mini-apps.md](../design/15-mini-apps.md) for the full per-app design.

## Tracking status

Each task file's frontmatter has a `status` field. Update it as work proceeds: `pending → in-progress → complete` (or `blocked` with a `blocked-by` note).
