---
status: pending
phase: example
depends-on: ["11", "12", "13", "14", "15", "16", "17", "18"]
implements:
  - ../design/00-overview.md
  - ../design/06-chrome-modes.md
---

# 19 — Kitchen-sink Tauri example

## Goal

Build `examples/kitchen-sink-react`: a real Tauri app that exercises every plugin surface — both chrome modes, theme/accent/contrast/reduced-motion subscription, declarative menu, declarative tray, icon registry. This is the canonical demo, the visual-regression target, and the primary manual-testing surface.

## Steps

1. **Scaffold**
   ```bash
   cd examples
   pnpm create tauri-app@latest kitchen-sink-react --beta
   # Choose: TypeScript, React, Vite, default
   cd kitchen-sink-react
   ```

   Then:
   - Replace dependencies with workspace versions: `"@native-ui/react": "workspace:*"`, `"@native-ui/icons": "workspace:*"`, `"@native-ui/tokens": "workspace:*"`, `"@native-ui/tauri": "workspace:*"`.
   - Add `tauri-plugin-native-ui = { path = "../../crates/tauri-plugin-native-ui" }` to `src-tauri/Cargo.toml`.

2. **Tailwind 4 + tokens**
   `src/styles.css`:
   ```css
   @import "tailwindcss";
   @import "@native-ui/tokens/css";
   @import "@native-ui/react/chrome.css";

   @theme {
     --color-bg: var(--nui-color-bg);
     --color-fg: var(--nui-color-fg);
     --color-accent: var(--nui-accent);
     --color-card-bg: var(--nui-card-bg);
     --font-sans: var(--nui-font-sans);
     --font-mono: var(--nui-font-mono);
     --radius-window: var(--nui-window-radius);
     --duration-50: var(--nui-duration-50);
     --duration-150: var(--nui-duration-150);
     --duration-200: var(--nui-duration-200);
     --ease-decelerate: var(--nui-ease-decelerate);
   }
   ```

3. **Two chrome variants in one app**
   The kitchen-sink ships two windows (or one window with a query-param switch) so reviewers can exercise both modes. Recommended: two separate `tauri.conf.json` window configs.

   `src-tauri/tauri.conf.json`:
   ```jsonc
   {
     "app": {
       "macOSPrivateApi": false,
       "windows": [
         {
           "label": "main-native",
           "title": "Kitchen Sink — Native Chrome",
           "width": 1280, "height": 800,
           "decorations": true,
           "transparent": false
         },
         {
           "label": "main-custom",
           "title": "Kitchen Sink — Custom Chrome",
           "width": 1280, "height": 800,
           "decorations": false,
           "transparent": true,
           "titleBarStyle": "Overlay",
           "trafficLightPosition": { "x": 19, "y": 24 }
         }
       ]
     }
   }
   ```

   The "main-native" window is the default; the menu has a "Window → Open Custom Chrome…" item that opens the second window.

4. **Plugin registration**
   `src-tauri/src/lib.rs`:
   ```rust
   pub fn run() {
       tauri::Builder::default()
           .plugin(tauri_plugin_native_ui::init())
           .run(tauri::generate_context!())
           .expect("error while running tauri application");
   }
   ```

5. **`bootstrap()` in `main.tsx`**
   ```tsx
   import { bootstrap, ThemeProvider, MenuSchemaProvider } from "@native-ui/react";

   const params = new URLSearchParams(location.search);
   const chrome = (params.get("chrome") ?? "native") as "native" | "custom";

   await bootstrap({ chrome });

   const root = createRoot(document.getElementById("root")!);
   root.render(
     <ThemeProvider>
       <MenuSchemaProvider schema={menuSchema}>
         <App />
       </MenuSchemaProvider>
     </ThemeProvider>
   );
   ```

6. **App layout**
   ```
   src/
   ├── main.tsx
   ├── App.tsx
   ├── pages/
   │   ├── Home.tsx                  # /
   │   ├── ChromeModes.tsx           # /chrome
   │   ├── MenuShowcase.tsx          # /menu
   │   ├── TrayShowcase.tsx          # /tray
   │   ├── Theme.tsx                 # /theme
   │   ├── Icons.tsx                 # /icons (with data-platform-override side-by-side)
   │   └── States.tsx                # /states/{component} — for visual regression
   ├── chrome.tsx                    # the <Titlebar> with platform branching
   └── menu/
       └── schema.ts                 # the MenuSchema constant
   ```

   Use **TanStack Router** for routing. Why: it's the canonical Tauri kitchen-sink router (per the project prompt's tooling) and supports nested layouts cleanly.

7. **Pages content**

   **Home.tsx** — Quick start cards: "Native chrome", "Custom chrome", "Theme subscription", "Menu", "Tray", "Icons". Each links to its showcase.

   **ChromeModes.tsx** — Side-by-side text + button to "Open custom-chrome window".

   **MenuShowcase.tsx** — Live menu: file/edit/view/window submenus with predefined items + custom items + check items. Buttons that mutate the schema (e.g., "Toggle Always-on-top check" updates the `<Check>` node's `checked` and re-applies). Logs `native-ui://menu-action` events.

   **TrayShowcase.tsx** — Buttons to apply different tray schemas (idle / notification / recording icon variants). Logs `native-ui://tray-action`.

   **Theme.tsx** — Live readouts of `useTheme()`, `useAccent()`, `useContrast()`, `useReducedMotion()`. Visual swatches showing how tokens change with system settings.

   **Icons.tsx** — Grid of all ~120 icon names. Per-subtree `data-platform-override` blocks for side-by-side mac/win/linux comparison (the saved-memory dev tool — *not* a runtime override).

   **States.tsx** — A grid of every component in every state, used as a Lost Pixel visual-regression target. Disable animations on this route via a CSS rule on `body[data-states-page]`.

8. **`<Titlebar>` integration**
   `src/chrome.tsx`:
   ```tsx
   import { Titlebar, WindowControls, TrafficLights, MenuBar } from "@native-ui/react";

   export function AppChrome() {
     return (
       <Titlebar>
         <Titlebar.LeftSlot>
           <TrafficLights />
           <MenuBar />
         </Titlebar.LeftSlot>
         <Titlebar.CenterSlot>
           <span className="font-medium">Kitchen Sink</span>
         </Titlebar.CenterSlot>
         <Titlebar.RightSlot>
           <WindowControls />
         </Titlebar.RightSlot>
       </Titlebar>
     );
   }
   ```

9. **Capabilities**
   `src-tauri/capabilities/default.json5`:
   ```json5
   {
     "$schema": "../gen/schemas/desktop-schema.json",
     "identifier": "default",
     "description": "Kitchen-sink default capabilities",
     "windows": ["*"],
     "permissions": [
       "core:default",
       "native-ui:default",
       "native-ui:allow-chrome",
       "native-ui:allow-menu-mutate",
       "native-ui:allow-tray-mutate"
     ]
   }
   ```

10. **Run the app**
    `pnpm --filter kitchen-sink-react tauri dev` — confirm:
    - Native window: OS-drawn titlebar, OS menu bar (or app menu on macOS).
    - Custom window: HTML titlebar, traffic lights / window controls / menu bar appropriate per platform.
    - Theme toggle (system) immediately updates colors.
    - Accent change (system) updates accent swatches.
    - Menu/tray actions log to console.

## Acceptance criteria

- [ ] `pnpm --filter kitchen-sink-react tauri dev` opens the app on all three OSes.
- [ ] Both chrome modes render correctly:
  - macOS native: traffic lights at default position, menu bar at top of screen.
  - macOS custom: traffic lights at (19, 24), menu bar at top of screen, no HTML menu bar in the window.
  - Win 11 native: standard caption buttons, snap zones work.
  - Win 11 custom: HTML caption buttons + HTML menu bar in the window, snap zones work via [task 14](./14-windows-snap-layouts.md).
  - Linux GNOME native: GTK header bar.
  - Linux GNOME custom: scaffold-level rendering (best-effort — see [05-platform-linux.md](../design/05-platform-linux.md)).
- [ ] Theme system changes (light↔dark) are reflected within 100ms.
- [ ] Accent system changes are reflected within 100ms.
- [ ] Menu changes apply through the reconciler (no flicker, no recreate).
- [ ] Tray icon swaps apply through the reconciler.
- [ ] Icons page renders all 120 registered names.
- [ ] States page is reachable for Lost Pixel snapshot capture.
- [ ] `data-platform-override` on the Icons page only affects `<Icon>` rendering — chrome and theme remain truthful.

## Out of scope

- Mini apps (Calendar, Contacts, Calculator, Music Player, NotePad) — out of MVP per [00-overview.md](../design/00-overview.md). They land in v1.0.
- Storybook — unnecessary for MVP given the kitchen-sink's coverage; add in v1.0 alongside more components.

## Notes

- The kitchen-sink is the **canonical visual-regression target**. Routes like `/states/titlebar`, `/states/menu`, `/states/icons` give Lost Pixel stable per-component baselines.
- The two-window pattern is deliberate: the alternative — one window with a runtime `chrome` toggle — would violate the [two-chrome-mode contract](../design/06-chrome-modes.md#contract). The mode is decided at app boot.
- Use TanStack Router (per project prompt) — its file-based router maps cleanly to `/chrome`, `/menu`, etc.
