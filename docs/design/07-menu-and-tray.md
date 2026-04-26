---
status: draft
---

# 07 — Menu & Tray

## Why this exists at all

Per saved guidance ([Justify plugin value-add over raw Tauri API]): an early proposal wrapped Tauri's entire `tauri::menu::*` surface (six commands, custom IPC topic, menu registry). The honest answer was that ~70% of the plan re-implemented what Tauri already does. This design keeps only the differentiated surface:

| Capability                              | Where it lives                                                       |
|-----------------------------------------|----------------------------------------------------------------------|
| Build a menu, set as app menu           | `@tauri-apps/api/menu` — **delegated**, plugin does nothing          |
| Imperative `setText`/`setEnabled`/`insert` | `@tauri-apps/api/menu` — **delegated**                            |
| Window-scoped vs app-scoped menu        | `@tauri-apps/api/menu` — **delegated**                                |
| Native context-menu popup               | `@tauri-apps/api/menu` `Menu.popup()` — **delegated**                  |
| Declarative menu schema → reconciled diff against live menu tree | **plugin value-add**                            |
| Custom-chrome HTML menu bar (Win/Linux) | **plugin value-add**                                                 |
| Predefined-item smoothing across platforms (e.g. macOS NativeIcons, sensible Win/Linux fallbacks) | **plugin value-add**                          |
| Chrome-mode awareness (HTML menu bar `null` on macOS, `null` on Linux when `globalMenuAvailable = true`, `null` on `chrome: 'native'` everywhere) | **plugin value-add**                            |
| Linux global menu auto-routing (dbusmenu registration when `com.canonical.AppMenu.Registrar` is available) | **plugin value-add**                        |

The strongest plugin value-add is **menu bar while `decorations: false`** — Tauri has no answer there. That anchors the design.

## Declarative menu schema

Consumers describe the menu as a JSON tree, not as imperative IPC calls. The shape:

```ts
// packages/tauri-bindings/src/menu.ts
export type MenuSchema = {
  items: MenuItemNode[];
};

export type MenuItemNode =
  | SubmenuNode
  | ItemNode
  | CheckItemNode
  | IconItemNode
  | PredefinedItemNode
  | SeparatorNode;

export type SubmenuNode = {
  type: "submenu";
  id: string;
  label: string;
  enabled?: boolean;
  items: MenuItemNode[];
};

export type ItemNode = {
  type: "item";
  id: string;
  label: string;
  enabled?: boolean;
  accelerator?: string; // e.g. "Cmd+S" — auto-mapped to "Ctrl+S" on Win/Linux
  iconName?: string;    // resolves through @native-ui/icons (see 09-icons.md)
};

export type CheckItemNode = {
  type: "check";
  id: string;
  label: string;
  checked?: boolean;
  enabled?: boolean;
  accelerator?: string;
};

export type IconItemNode = ItemNode & { iconName: string };

export type PredefinedItemNode = {
  type: "predefined";
  kind:
    | "separator" | "copy" | "cut" | "paste" | "selectAll" | "undo" | "redo"
    | "minimize" | "maximize" | "fullscreen" | "hide" | "hideOthers" | "showAll"
    | "closeWindow" | "quit" | "about" | "services" | "help";
};

export type SeparatorNode = { type: "separator" };
```

`menu.applyDeclarative(schema)` is the only command. Internally the Rust reconciler:

1. Looks up the existing app/window menu via `tauri::Manager::menu()`.
2. Walks both trees in parallel and emits a sequence of minimal mutations against the live menu (`set_text`, `set_enabled`, `set_checked`, `set_accelerator`, `insert_at`, `remove`).
3. Returns once the diff is applied. Any `MenuEvent` from `tauri::AppHandle::on_menu_event` is forwarded as `native-ui://menu-action` with `{ id, checked? }`.

The diff is keyed on `id` — not position. Reordering in the schema reorders the live menu via `remove`+`insert_at`. Adding an item appends at the right index. Removing an item calls `remove`.

### Why a reconciler, not just `setMenu(newMenu)`

Every property setter in `tauri::menu` is an asynchronous IPC roundtrip (Rust → JS event → Rust mutate). Rebuilding a 50-item menu structure from scratch has perceptible latency (>16ms on macOS — one frame). The reconciler issues only the minimal set of mutations and keeps the live menu reference stable.

Profile target: **menu mutation under 16ms** (one frame at 60Hz). Measured via Criterion (Rust-side) and `performance.measure` (JS-side). See [12-testing.md § benchmarks](./12-testing.md#benchmarks).

## Per-platform behavior

### macOS

The menu is **always native**. Even in `chrome: 'custom'`, the global menu bar is rendered by `NSApplication` at the top of the screen. `<MenuBar>` returns `null` on macOS regardless of chrome mode.

`menu.applyDeclarative(schema)` builds a `tauri::menu::Menu` and calls `setAsAppMenu`. The reconciler diffs subsequent applies against the live `Menu`.

Predefined items map to:
- `quit` → `PredefinedMenuItem::Quit`
- `about` → `PredefinedMenuItem::About`
- `services` → `PredefinedMenuItem::Services`
- `hide`, `hideOthers`, `showAll` → respective `PredefinedMenuItem` variants
- `minimize`, `maximize`, `closeWindow`, `fullscreen` → respective variants
- Edit set (`copy`/`cut`/`paste`/`selectAll`/`undo`/`redo`) → respective variants

Icons on `IconItemNode` resolve to `IconMenuItem::NativeIcon` first, then bundled SVG (rendered as PNG bitmap and passed to `IconMenuItem::Icon`).

### Windows

In `chrome: 'native'`, the menu lives in the OS-drawn native window menu (`SetMenu` HMENU). `tauri::menu::Menu` is wired to this. Looks like a Win32 menu — what users expect.

In `chrome: 'custom'`, the OS menu is **suppressed** (`SetMenu(hwnd, NULL)`) and a custom HTML menu bar is rendered by `<MenuBar>`. The plugin's value-add is the custom-chrome menu bar — see below.

Predefined items: most map directly. macOS-specific predefined items (`hide`, `hideOthers`, `showAll`, `services`, `about`) are filtered out on Windows by the reconciler — the schema is the same; the Rust side knows what to skip.

### Linux

`menu.applyDeclarative(schema)` is the same call as on other platforms. The plugin routes based on DE capabilities detected at startup:

| Condition | Route | `<MenuBar>` |
|-----------|-------|-------------|
| `globalMenuAvailable = true` | Export dbusmenu tree on session bus; call `com.canonical.AppMenu.Registrar.RegisterWindow(xid, path)` | `null` (DE renders the global bar) |
| `globalMenuAvailable = false`, `chrome: 'custom'`, CSD DE | HTML `<MenuBar>` | renders |
| `globalMenuAvailable = false`, `chrome: 'native'` | nothing | `null` |

`globalMenuAvailable` is detected at plugin init by pinging `com.canonical.AppMenu.Registrar` (see [05-platform-linux.md § Menu bar](./05-platform-linux.md#menu-bar)) and exposed in `platform.info()`. Developers do not branch on this — the plugin routes automatically.

When `globalMenuAvailable = true`, the plugin registers a `com.canonical.dbusmenu` service and calls `Registrar.RegisterWindow`. On subsequent `menu.applyDeclarative` calls the reconciler emits `LayoutUpdated` and `ItemsPropertiesUpdated` signals. Item activation arrives via `EventGroup` and is forwarded as `native-ui://menu-action` — the same event topic as every other platform.

Linux menu work is **v1.1** scope. In MVP, `globalMenuAvailable` is detected and exposed and `<MenuBar>` respects it, but dbusmenu registration is a no-op (`tracing::warn!`).

## Custom-chrome menu bar (Win/Linux)

`<MenuBar>` is the plugin's value-add for custom-chrome apps. It renders an HTML menu bar that matches the behavior of a native OS menu bar on Windows and Linux (when the DE has no global menu).

`<MenuBar>` returns `null` in three cases: macOS (always), Linux when `globalMenuAvailable = true` (DE renders the global bar instead), and `chrome: 'native'` on any platform (OS draws it).

### Behavior library

The `<MenuBar>` requires **menubar-level coordination** that a single `@zag-js/menu` machine does not provide. Specifically, hover-to-open roving requires shared "menubar active" state across all top-level triggers. Zag.js does not currently ship a `menubar` machine. Per the fallback strategy in [10-components.md § behavior-layer](./10-components.md#behavior-layer), we use **`react-aria-components`' `Menubar` + `MenuTrigger` + `Menu` + `Submenu`** primitives for the React adapter — these are gold-standard ARIA implementations that cover all required behaviors out of the box. Bits UI's `Menubar` is used for the Svelte adapter.

### Schema additions for menubar display

`SubmenuNode` gains a `mnemonic` field:

```ts
export type SubmenuNode = {
  type: "submenu";
  id: string;
  label: string;
  mnemonic?: string; // single letter matching a char in label; e.g. 'F' for "File"
  enabled?: boolean;
  items: MenuItemNode[];
};
```

Convention mirrors Win32 resource strings: the mnemonic letter matches the character that would carry `&` in a Win32 resource (e.g., `label: "File"` + `mnemonic: "F"`). The schema accepts an explicit `mnemonic` string rather than the `&`-prefix convention to keep the schema legible in JSON.

### Hover-to-open (roving)

When the menubar is in **active mode** (any top-level menu is open), hovering over a sibling top-level trigger immediately closes the current menu and opens the hovered one — no click required. This is the defining characteristic of a native menu bar.

- **Enter active mode**: user clicks a top-level trigger, or focuses it via keyboard and opens it.
- **Exit active mode**: Esc, click outside the menu tree, or focus leaves the menubar entirely.
- **Hover in inactive state**: hovering alone does not open menus (prevents accidental activation while the mouse passes across the titlebar drag region).
- **Toggle**: clicking an already-open trigger closes it (deactivates).

react-aria-components' `Menubar` handles this state automatically.

### Mnemonics (Alt+Letter)

- **Alt alone** (keydown): focuses the menubar (existing spec), and **makes mnemonic underlines visible** across all top-level labels.
- **Alt+Letter** (while Alt is held): directly opens the matching top-level submenu without requiring the menubar to be focused first.
- **Letter alone** (while menubar is focused and no menu is open): opens the matching top-level submenu.
- **Underline rendering**: wrap the mnemonic character in `<u class="nui-mnemonic">`. In normal state the underline is hidden (`text-decoration: none; font-style: inherit`). On `:root[data-menu-mnemonics-visible] .nui-mnemonic` apply `text-decoration: underline`. A global `keydown`/`keyup` handler on `Alt` toggles `data-menu-mnemonics-visible` on `<html>`.
- Mnemonics are **Windows-only behavior** — skip the visibility toggle on Linux and the keyboard handler on macOS (moot, since `<MenuBar>` returns null there).

### Accelerator display

`ItemNode.accelerator` is rendered as a right-aligned label in the popup menu item row. Platform rendering:

| Schema value | Windows display | Linux display |
|---|---|---|
| `"Cmd+S"` | `Ctrl+S` | `Ctrl+S` |
| `"Ctrl+Shift+S"` | `Ctrl+Shift+S` | `Ctrl+Shift+S` |

The accelerator column is always present and right-aligned (flex: `justify-content: space-between`), so labels don't shift between items that have and don't have accelerators. The accelerator text itself is de-emphasized via `--nui-color-fg-muted` and a smaller font size.

```
┌───────────────────────────────────┐
│  Save                   Ctrl+S    │
│  Save As…         Ctrl+Shift+S    │
│  ─────────────────────────────    │
│  Open…                  Ctrl+O    │
│  Recent Files        ▶            │
└───────────────────────────────────┘
```

Accelerator display is visual only — actual shortcut registration is the consumer's responsibility.

### Submenu hover delay and mouse safety triangle

For nested submenus (a `SubmenuNode` inside a popup), hovering a trigger item:

1. Opens the nested submenu after a **300 ms delay** — prevents flickering when the cursor moves across submenu triggers without intent to open.
2. Keeps the nested submenu open while the cursor is inside the **mouse safety triangle**: the triangular zone between the current cursor position and the far corners of the nested submenu panel. This prevents accidental dismissal when the cursor moves diagonally from the trigger toward the submenu.

Implementation: use `@floating-ui/react`'s `safePolygon` option on the `useHover` interaction hook (which react-aria-components delegates to internally). No custom triangle math needed.

### Check and radio state

`CheckItemNode` renders a leading **checkmark glyph** (✓) when `checked: true`. The icon slot is **always reserved at fixed width** (same column as the icon slot) so labels don't shift when items toggle. `role="menuitemcheckbox"` + `aria-checked`.

Radio groups (future `RadioGroupNode` / `RadioItemNode` in v1) use `role="menuitemradio"` + `aria-checked`, with only one `true` per group enforced by the reconciler.

### Icon slot

`ItemNode.iconName` / `IconItemNode` renders the icon in the leading slot (same fixed-width column as the checkmark). Until `@native-ui/icons` resolution lands ([task 18](../tasks/18-icons-package.md)), an empty `<span aria-hidden="true" class="nui-menuitem__icon-slot" />` preserves the column width so the layout is stable.

Icons and checkmarks share one column — a menu item cannot show both simultaneously.

### Disabled items

`enabled: false` → `aria-disabled="true"`, `pointer-events: none`, `opacity: var(--nui-disabled-opacity)`. Disabled items remain in the keyboard arrow-key sequence (removing them would change the announced count for screen readers) but are **skipped** by the keyboard handler for Enter/Space activation. react-aria handles this correctly.

### Accessibility

- `role="menubar"` on the bar, `role="menuitem"` + `aria-haspopup="menu"` on top-level triggers, `role="menu"` on popup panels, `role="menuitem"` / `role="menuitemcheckbox"` on leaf items.
- Keyboard (react-aria-components defaults, all required):
  - **Left / Right arrow**: move between top-level items; opens the next item's menu if menubar is in active mode.
  - **Down arrow** on top-level trigger: opens the submenu and moves focus to first item.
  - **Up / Down arrow** inside a menu: navigate items (wraps).
  - **Right arrow** on a submenu trigger inside a popup: opens the nested submenu.
  - **Left arrow** inside a nested submenu: closes it, returns focus to the trigger.
  - **Home / End**: jump to first / last item in the current menu.
  - **Type-ahead**: pressing a letter key focuses the next item in the open menu whose label starts with that letter (cycles if multiple).
  - **Enter / Space**: activates the focused item.
  - **Alt** (Windows): shows mnemonic underlines; focuses menubar. Alt alone does NOT open any menu.
  - **Alt+Letter** (Windows): opens the matching top-level submenu.
  - **F10** (Windows): focuses menubar.
  - **Esc**: closes the innermost open menu; if at top level, exits active mode.
- Focus ring: `outline`-based (not `box-shadow`), meets `forced-colors: active`.
- Separator: `role="separator"` + `aria-orientation="horizontal"`.

## Tray reconciler

Same pattern as menu, applied to `tauri::tray::TrayIconBuilder`:

```ts
// packages/tauri-bindings/src/tray.ts
export type TraySchema = {
  iconName?: string;     // resolves via @native-ui/icons
  iconRgba?: { rgba: Uint8Array; width: number; height: number };
  tooltip?: string;
  menu?: MenuSchema;     // reuses the same MenuSchema type
};
```

`tray.applyDeclarative(schema)` creates the `TrayIcon` once and mutates on subsequent applies. Linux quirks documented in [05-platform-linux.md § system-tray](./05-platform-linux.md#system-tray):

- Tooltip largely unsupported across Linux — the plugin silently ignores `tooltip` on Linux.
- The tray menu cannot be removed once set, only mutated. The reconciler always mutates, never recreates.

`native-ui://tray-action` fires with `{ id }` when a tray menu item is invoked.

Tray icons have a 16×16 minimum on Windows; on macOS they should be templates (single-color, supporting dark/light tray). The reconciler enforces these constraints when it accepts `iconRgba`. For `iconName`, the icon resolution prefers a "tray" variant in `@native-ui/icons` — see [09-icons.md § tray icons](./09-icons.md#tray-icons).

## Failure modes

- **Schema with duplicate IDs**: validation in TS rejects before sending. Rust validates again as a defense in depth and returns `PluginError::InvalidArgument("duplicate menu id: foo")`.
- **`menu.applyDeclarative` called before any menu exists**: Rust creates a fresh `Menu` and applies. (`Manager::menu()` returns `None` initially.)
- **`tray.applyDeclarative` called twice with different `iconName`**: the reconciler rebuilds only the icon part; the `TrayIcon` instance is preserved.
- **`menu.applyDeclarative` schema dropping the only window**: e.g., schema removes the "Window" submenu. Allowed; it's the consumer's choice.

## Out of scope

- **Native context menus on Win/Linux** — consumers use `Menu.popup()` directly from `@tauri-apps/api/menu`. The plugin doesn't add a wrapper.
- **Native context menus on macOS** — same. (VoiceOver / menu rotor integration mandates real `NSMenu`, but `Menu.popup()` already exposes that.)
- **Menu icon import from arbitrary URLs.** Only icons resolvable through `@native-ui/icons` (or explicit `iconRgba` bitmap) are accepted. This keeps the icon licensing story enforceable.
- **Generated accelerator hints in the menu bar UI.** Future v1.x; out of MVP.

## Open questions

- Whether to expose a TS-side observable that mirrors the live menu structure (so app code can react to menu changes). Lean toward "no" for MVP — it's the consumer's schema, they own it.
- Whether to allow `accelerator: 'auto'` for cross-platform mapping (e.g., Cmd+Q on macOS, Alt+F4 on Win). Lean toward yes; cheap to implement.
