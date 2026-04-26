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
   - Add third-party plugin JS deps to `package.json`:
     ```json
     "@tauri-apps/plugin-notification": "^2",
     "@tauri-apps/plugin-dialog": "^2",
     "@tauri-apps/plugin-store": "^2",
     "@tauri-apps/plugin-clipboard-manager": "^2",
     "@tauri-apps/plugin-updater": "^2",
     "@tauri-apps/plugin-window-state": "^2"
     ```
   - Add matching Cargo deps to `src-tauri/Cargo.toml`:
     ```toml
     tauri-plugin-notification = "2"
     tauri-plugin-dialog = "2"
     tauri-plugin-store = "2"
     tauri-plugin-clipboard-manager = "2"
     tauri-plugin-updater = "2"
     tauri-plugin-window-state = "2"
     ```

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
           .plugin(tauri_plugin_notification::init())
           .plugin(tauri_plugin_dialog::init())
           .plugin(tauri_plugin_store::Builder::default().build())
           .plugin(tauri_plugin_clipboard_manager::init())
           .plugin(tauri_plugin_updater::Builder::new().build())
           .plugin(tauri_plugin_window_state::Builder::default().build())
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
   │   ├── Home.tsx                  # / — plugin surface cards + mini-app launcher gallery
   │   ├── ChromeModes.tsx           # /chrome
   │   ├── Components.tsx            # /components — categorized component gallery
   │   ├── MenuShowcase.tsx          # /menu
   │   ├── TrayShowcase.tsx          # /tray
   │   ├── ThirdParty.tsx            # /third-party — live plugin integration demos
   │   ├── Theme.tsx                 # /theme
   │   ├── Icons.tsx                 # /icons (with data-platform-override side-by-side)
   │   └── States.tsx                # /states/{component} — for visual regression
   ├── chrome.tsx                    # the <Titlebar> with platform branching
   └── menu/
       └── schema.ts                 # the MenuSchema constant
   ```

   Use **TanStack Router** for routing. Why: it's the canonical Tauri kitchen-sink router (per the project prompt's tooling) and supports nested layouts cleanly.

7. **Pages content**

   **Home.tsx** — Two sections:

   *Section A — Plugin surface cards* (3-column grid, small): Native Chrome, Custom Chrome, Components, Menus, Tray, Third-party Plugins, Theme, Icons, States. Each card is a navigation link.

   *Section B — Mini App Gallery* (2–3 column grid, larger cards): Calendar, Calculator, Contacts, Music Player, NotePad. Each card shows: app name, one-line description, chrome mode badge (`native` or `custom`), key plugin chips (e.g., "tauri-plugin-sql", "tauri-plugin-notification"), and an "Open" button that is **disabled** with a "Coming in v1.0" tooltip in the MVP. The cards are present now so the `Home.tsx` structure is stable — no restructuring needed when tasks 23–27 land.

   **ChromeModes.tsx** — Side-by-side text + button to "Open custom-chrome window".

   **Components.tsx** — Categorized showcase of every v1.0 component with live interactive demos. Four sections:
   - *Navigation:* Sidebar (with live content), Toolbar (with segmented control), Breadcrumbs
   - *Overlays:* Sheet (open/close demo), Toast (trigger button), Tooltip (hover demo), Context menu (right-click target), Popover (trigger button)
   - *Layout:* Status bar (with live text), Resizable panes (draggable separator demo)
   - *Data Display:* Tree view (file-tree demo data), List view (contacts demo data), Progress bar (determinate + indeterminate), Spinner (three sizes), Badge (various counts), Color picker

   Each component section: title, one-sentence description, live interactive demo, "Platform notes" collapse. This page doubles as the visual-regression target for v1.0 components at `/states/components`.

   **MenuShowcase.tsx** — Live menu: file/edit/view/window submenus with predefined items + custom items + check items. Buttons that mutate the schema (e.g., "Toggle Always-on-top check"). Logs `native-ui://menu-action` events.

   **TrayShowcase.tsx** — Buttons to apply different tray schemas (idle / notification / recording icon variants). Logs `native-ui://tray-action`.

   **ThirdParty.tsx** — One section per showcased plugin: notification (trigger test notification button), dialog (open/save file demo buttons), store (read/write key-value demo), clipboard-manager (copy text / read clipboard demo), updater ("Check for Updates" button — shows dev-mode message if no update endpoint is configured), window-state (informational panel explaining that all mini apps use this). Each section shows: capability/permission required, the JS API call used, a live interactive demo.

   **Theme.tsx** — Live readouts of `useTheme()`, `useAccent()`, `useContrast()`, `useReducedMotion()`. Visual swatches showing how tokens change with system settings.

   **Icons.tsx** — Grid of all ~120 icon names. Per-subtree `data-platform-override` blocks for side-by-side mac/win/linux comparison (dev tool — *not* a runtime override).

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

11. **Update menu schema**
    Add to `menu/schema.ts`:
    - `File > Open Mini App >` submenu with items for each of the five mini apps. In MVP these items log "Coming in v1.0" to the console; they'll be wired to `WebviewWindow` in tasks 23–27.
    - `Help > Check for Updates…` wired to `@tauri-apps/plugin-updater`'s `check()` method. Show a dialog with the update status; in dev mode it logs "No update endpoint configured".
    - `Help > Third-party Plugins…` navigates to `/third-party`.

12. **Mini-app placeholder window configs**
    Add five entries with `create: false` to `src-tauri/tauri.conf.json`'s `app.windows` array:
    ```jsonc
    { "label": "mini-calendar", "title": "Calendar", "width": 1100, "height": 750, "minWidth": 800, "minHeight": 600, "decorations": true, "create": false },
    { "label": "mini-calculator", "title": "Calculator", "width": 320, "height": 500, "decorations": false, "transparent": true, "create": false },
    { "label": "mini-contacts", "title": "Contacts", "width": 900, "height": 650, "minWidth": 700, "minHeight": 500, "decorations": true, "create": false },
    { "label": "mini-music", "title": "Music", "width": 1000, "height": 680, "minWidth": 800, "minHeight": 560, "decorations": false, "transparent": true, "create": false },
    { "label": "mini-notepad", "title": "Untitled — NotePad", "width": 800, "height": 600, "minWidth": 500, "minHeight": 400, "decorations": false, "transparent": true, "create": false }
    ```
    These stubs mean the kitchen-sink already declares the window shapes; tasks 23–27 will populate the actual app content.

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
- [ ] `Home.tsx` renders both plugin-surface cards (Section A) and mini-app gallery cards (Section B).
- [ ] Mini-app gallery cards show chrome mode badge, plugin chips, and a disabled "Open" button with "Coming in v1.0" tooltip.
- [ ] `/components` page renders all four component categories (Navigation, Overlays, Layout, Data Display) with live interactive demos.
- [ ] `/third-party` page renders all six plugin sections with interactive demos.
- [ ] `Help > Check for Updates…` invokes `tauri-plugin-updater` (logs "No update endpoint configured" in dev mode).
- [ ] `File > Open Mini App >` submenu lists all five mini apps (logs "Coming in v1.0" on click in MVP).

## Out of scope

- Mini-app implementations (Calendar, Calculator, Contacts, Music Player, NotePad) — tasks 23–27, v1.0. The launcher cards and `tauri.conf.json` window stubs are included in this task; the actual app UIs are not.
- Storybook — unnecessary for MVP given the kitchen-sink's coverage; add in v1.0 alongside more components.
- Live update server configuration — `Help > Check for Updates…` shows a dev-mode message when no update endpoint is set; real endpoint config is deployment-specific.

## Notes

- The kitchen-sink is the **canonical visual-regression target**. Routes like `/states/titlebar`, `/states/menu`, `/states/icons` give Lost Pixel stable per-component baselines.
- The two-window pattern is deliberate: the alternative — one window with a runtime `chrome` toggle — would violate the [two-chrome-mode contract](../design/06-chrome-modes.md#contract). The mode is decided at app boot.
- Use TanStack Router (per project prompt) — its file-based router maps cleanly to `/chrome`, `/menu`, etc.
