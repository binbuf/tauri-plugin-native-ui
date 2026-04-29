---
status: complete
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

3. **Single window, persisted chrome mode**
   The kitchen-sink opens one window. The chrome mode (`custom` by default on first run) is persisted via `tauri-plugin-store` and applied on each launch. Switching modes requires a relaunch — see the design note at the end of this task.

   `tauri.conf.json` declares no auto-created windows. `lib.rs` reads the stored preference in `.setup()` and builds the window programmatically with the correct flags:

   `src-tauri/tauri.conf.json`:
   ```jsonc
   {
     "app": {
       "macOSPrivateApi": false,
       "windows": []
     }
   }
   ```

   `src-tauri/src/lib.rs` (`.setup()` addition):
   ```rust
   .setup(|app| {
       let store = app.store("settings.json")?;
       let chrome_mode = store
           .get("chrome_mode")
           .and_then(|v| v.as_str().map(|s| s.to_owned()))
           .unwrap_or_else(|| "custom".to_owned());   // custom is the first-run default

       let (decorations, transparent) = if chrome_mode == "native" {
           (true, false)
       } else {
           (false, true)
       };

       WebviewWindowBuilder::new(
           app,
           "main",
           WebviewUrl::App(format!("index.html?chrome={chrome_mode}").into()),
       )
       .title("Kitchen Sink")
       .inner_size(1280.0, 800.0)
       .decorations(decorations)
       .transparent(transparent)
       .build()?;
       Ok(())
   })
   ```

   On first run (no stored preference), the app opens in `custom` chrome mode.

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

   // The Rust setup hook sets ?chrome=... based on the stored preference (default: "custom").
   const params = new URLSearchParams(location.search);
   const chrome = (params.get("chrome") ?? "custom") as "native" | "custom";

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

6a. **Chrome mode selector and restart commands**

    Add two Rust commands to `src-tauri/src/lib.rs` and register them:

    ```rust
    #[tauri::command]
    fn set_chrome_mode(app: AppHandle, mode: String) -> Result<(), String> {
        let store = app.store("settings.json").map_err(|e| e.to_string())?;
        store.set("chrome_mode", mode);
        store.save().map_err(|e| e.to_string())
    }

    #[tauri::command]
    fn restart_app(app: AppHandle) {
        app.restart();
    }
    ```

    Wire them in the builder:
    ```rust
    .invoke_handler(tauri::generate_handler![set_chrome_mode, restart_app])
    ```

    Add `src/components/ChromeModeSelector.tsx`:
    - Reads current mode via `useChromeMode()` from `@native-ui/react`.
    - Renders a mode badge (`custom` or `native`) and a "Switch to [other mode] chrome" button.
    - On click: calls `invoke("set_chrome_mode", { mode: otherMode })`, then triggers a Toast: *"Restart required to apply."* with a **"Restart Now"** action button that calls `invoke("restart_app")`.

    Render `<ChromeModeSelector>` in both `Home.tsx` (Section A, Chrome Modes card) and `ChromeModes.tsx`.

7. **Pages content**

   **Home.tsx** — Two sections:

   *Section A — Plugin surface cards* (3-column grid, small): Native Chrome, Custom Chrome, Components, Menus, Tray, Third-party Plugins, Theme, Icons, States. Each card is a navigation link.

   *Section B — Mini App Gallery* (2–3 column grid, larger cards): Calendar, Calculator, Contacts, Music Player, NotePad. Each card shows: app name, one-line description, chrome mode badge (`native` or `custom`), key plugin chips (e.g., "tauri-plugin-sql", "tauri-plugin-notification"), and an "Open" button that is **disabled** with a "Coming in v1.0" tooltip in the MVP. The cards are present now so the `Home.tsx` structure is stable — no restructuring needed when tasks 23–27 land.

   **ChromeModes.tsx** — Current chrome mode badge, a short description of each mode's trade-offs (when to pick `native` vs `custom`), and `<ChromeModeSelector>`. Selecting a mode saves it to the store and shows the restart Toast.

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
    - First run: single window opens in `custom` chrome (HTML titlebar, traffic lights / caption buttons / HTML menu bar per platform).
    - Navigate to `/chrome` → `ChromeModeSelector` shows `custom` badge.
    - Click "Switch to native chrome" → Toast appears; click "Restart Now" → app relaunches with native OS chrome.
    - Navigate to `/chrome` → badge shows `native`.
    - Click "Switch to custom chrome" → restart → custom chrome restored.
    - On each mode: theme toggle (system) updates colors within 100ms, accent change updates swatches, menu/tray actions log to console.

11. **Update menu schema**
    Add to `menu/schema.ts`:
    - `File > Open Mini App >` submenu with items for each of the five mini apps. In MVP these items log "Coming in v1.0" to the console; they'll be wired to `WebviewWindow` in tasks 23–27.
    - `Help > Check for Updates…` wired to `@tauri-apps/plugin-updater`'s `check()` method. Show a dialog with the update status; in dev mode it logs "No update endpoint configured".
    - `Help > Third-party Plugins…` navigates to `/third-party`.
    - No `Window → Open Custom Chrome…` item — chrome switching is handled by `<ChromeModeSelector>` on the `/chrome` page (see step 6a).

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

- [ ] `pnpm --filter kitchen-sink-react tauri dev` opens a single window on all three OSes.
- [ ] First run (no stored preference) opens in `custom` chrome mode.
- [ ] `ChromeModeSelector` on `/chrome` shows the correct current mode badge.
- [ ] Switching mode and clicking "Restart Now" relaunches the app in the selected mode.
- [ ] After restart with `native`: macOS shows OS traffic lights at default position and global menu bar; Win 11 shows standard caption buttons with working snap zones; Linux GNOME shows GTK header bar.
- [ ] After restart with `custom`: macOS shows HTML titlebar with traffic lights at (19, 24), no HTML menu bar in the window; Win 11 shows HTML caption buttons + HTML menu bar in the window, snap zones work via [task 14](./14-windows-snap-layouts.md); Linux GNOME shows scaffold-level rendering (best-effort — see [05-platform-linux.md](../design/05-platform-linux.md)).
- [ ] Stored chrome mode preference survives `tauri dev` restart (reads from store on next launch).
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
- The relaunch pattern is deliberate and still honors the contract: the mode is decided once at app boot. The user is choosing which mode to *boot into next time*. A runtime chrome toggle (calling `set_decorations()` mid-session) would violate the contract; a relaunch does not. `tauri-plugin-store` persists the preference; `app.restart()` is the mechanism. See [06-chrome-modes.md § Mode selection UX](../design/06-chrome-modes.md#mode-selection-ux-for-multi-mode-apps).
- Use TanStack Router (per project prompt) — its file-based router maps cleanly to `/chrome`, `/menu`, etc.
