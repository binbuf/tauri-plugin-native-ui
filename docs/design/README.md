# Design & Architecture

This directory contains the design and architecture documents for `tauri-plugin-native-ui`. Read in order on first pass; reference individually after.

## How to read

- **00-overview** sets the project framing, MVP scope, and non-goals. Start here.
- **01-architecture** defines the monorepo, packages, and build/release shape.
- **02-rust-plugin** specifies the Rust crate's public surface and permissions model.
- **03–05** are platform deep dives (macOS, Windows, Linux).
- **06–11** are subsystems (chrome, menus/tray, theming, icons, components, accessibility).
- **12–14** are cross-cutting concerns (testing, distribution, risks).
- **15** is the mini-app gallery design (v1.0 example apps).

## Index

| #  | Document                                | Subject                                                  |
|----|-----------------------------------------|----------------------------------------------------------|
| 00 | [overview.md](./00-overview.md)         | Vision, scope, MVP definition, non-goals, framing        |
| 01 | [architecture.md](./01-architecture.md) | Monorepo, packages, build pipeline, polyglot publishing  |
| 02 | [rust-plugin.md](./02-rust-plugin.md)   | Crate structure, command surface, permissions, errors    |
| 03 | [platform-macos.md](./03-platform-macos.md) | macOS objc2 patterns, traffic lights, vibrancy, menu, accent |
| 04 | [platform-windows.md](./04-platform-windows.md) | DWM, HWND subclass, Snap Layouts, Mica, UISettings       |
| 05 | [platform-linux.md](./05-platform-linux.md) | ashpd, Adwaita-first, GNOME/KDE policy, WebKitGTK        |
| 06 | [chrome-modes.md](./06-chrome-modes.md) | Native vs custom chrome, contract, components            |
| 07 | [menu-and-tray.md](./07-menu-and-tray.md) | Declarative reconciler, custom-chrome menu bar, tray     |
| 08 | [theming.md](./08-theming.md)           | Token pipeline, theme detection, accent/contrast/motion  |
| 09 | [icons.md](./09-icons.md)               | Layered runtime resolution, fonts vs SVG, registry       |
| 10 | [components.md](./10-components.md)     | Component catalog, Zag.js behavior layer, platform skins |
| 11 | [accessibility.md](./11-accessibility.md) | A11y contracts, screen readers, keyboard, color modes    |
| 12 | [testing.md](./12-testing.md)           | Vitest + Browser Mode + Playwright + Lost Pixel + axe    |
| 13 | [distribution.md](./13-distribution.md) | Changesets, polyglot version sync, Starlight, releases   |
| 14 | [risks.md](./14-risks.md)               | Named risks and mitigations                              |
| 15 | [mini-apps.md](./15-mini-apps.md)       | Mini-app gallery: Calendar, Calculator, Contacts, Music, NotePad |

## Status

All documents are **Draft** unless marked otherwise. Sequence is approximately stable, but expect refinement as the Rust plugin and platform modules land.

## Source material

These designs derive from:
- [`docs/start/01-Prompt.md`](../start/01-Prompt.md) — original project prompt
- [`docs/start/02-Research.md`](../start/02-Research.md) — feasibility and architecture research
