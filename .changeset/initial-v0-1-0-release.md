---
"@native-ui/tokens": minor
"@native-ui/tauri": minor
"@native-ui/icons": minor
"@native-ui/react": minor
"@native-ui/_internal-rust-crate": minor
---

Initial v0.1.0 release: chrome-only MVP for macOS and Windows, with the
Linux Adwaita skin scaffolded. Ships:

- The `tauri-plugin-native-ui` Rust crate (titlebar, traffic-light
  delegate, Snap Layouts hit-testing, vibrancy / Mica, declarative
  `MenuSchema` and `TraySchema`, theme / accent / contrast / reduced-motion
  subscriptions).
- `@native-ui/tokens` — design tokens (CSS variables + TypeScript) with
  macOS, Windows, and Adwaita platform skins.
- `@native-ui/tauri` — framework-agnostic `invoke()` wrappers and event
  helpers.
- `@native-ui/icons` — bundled icon registry (Lucide / Phosphor /
  Fluent UI System Icons / chrome sprite) with a layered runtime
  resolver.
- `@native-ui/react` — React 18.3+/19 adapter: `bootstrap()`, platform
  / theme hooks, and the custom-chrome components.

See [docs/design/00-overview.md](https://github.com/binbuf/tauri-plugin-native-ui/blob/main/docs/design/00-overview.md)
for the full scope and the docs site at
[https://tauri-plugin-native-ui.dev](https://tauri-plugin-native-ui.dev)
for end-user documentation.
