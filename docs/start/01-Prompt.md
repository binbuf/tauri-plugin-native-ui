# tauri-plugin-native-ui

I am considering creating a Rust Tauri plugin that helps make web apps feel as much as native components as possible. We'll support Windows, MacOS, and Linux. We'll support native features for menu bars and all common widgets. We'll control the title bar and all the action buttons (traffic lights on MacOS). We'll use native system fonts. We'll simulate native physics and animations. We'll support accessibility, keyboard, and mouse interactions with all widgets. Our plugin will center around a kitchen sink example app that will showcase all the features of our plugin through a showcase of all components and several examples apps (Calendar, Contacts, Calculator, Music Player, NotePad). Some componentsd needed are title bar, menu bar, status bar, side bar, native system file and folder dialogs, slide out sheets, resizable panes, toasts, tooltips, context menus (html simulating native), popups, toolbar, tree view, list view, progress bars, spinners, badges, native icon library, and probably lots of other things I have not explicitly listed here.

## Goals

- Evaluate the feasibility of this project
- Be a critic; does this project make sense to do? Does it provide value to Rust Tauri users in open source space?
- If feasible and passes critic check, a complete architerctural design including widgets and components

##  Core platform frameworks, libraries, and tools to use

  - Tauri 2
  - Rust 2021
    - macOS: objc2, objc2-foundation, block2, window-vibrancy
    - Windows: windows crate (UI/DWM/GDI), window-vibrancy
  - @tauri-apps/api 2.1.1 on the JS side

  Frontend frameworks (dual-target)

  - React 18.3 + Svelte 5.55 — the ui, icons, motion packages ship both
  - Bits UI + Radix UI primitives (dialog, toast, tooltip, context-menu)
  - cmdk, TanStack Virtual (react + svelte), TanStack Router (kitchen-sink react)
  - Lucide as icon fallback (alongside SF Symbols / Segoe Fluent / Adwaita)

  Build & tooling

  - pnpm 9.12 workspaces, Node ≥20
  - Vite 5.4 + @vitejs/plugin-react, @sveltejs/vite-plugin-svelte
  - Tailwind CSS 4.1 (via @tailwindcss/vite)
  - TypeScript 5.6
  - Biome 1.9.4 (lint/format) — plus ESLint + eslint-plugin-svelte for the svelte kitchen-sink
  - svelte-check for Svelte typechecking

  Testing

  - Vitest 2.1 + jsdom (unit)
  - Playwright 1.48 (e2e + visual)
  - Chromatic (visual regression service)
  - pixelmatch + pngjs (custom visual diffs in svelte sink)
  - Criterion (Rust benches — benches/symbols)