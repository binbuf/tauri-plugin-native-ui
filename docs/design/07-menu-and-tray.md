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
| Chrome-mode awareness (HTML menu bar `null` on macOS, `null` on `chrome: 'native'` everywhere) | **plugin value-add**                            |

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

In `chrome: 'native'` on CSD-friendly DEs, GNOME-style apps don't have a menu bar at all (menus are app-specific in the header bar). The plugin emits `tracing::info!` and renders nothing.

In `chrome: 'custom'`, behavior matches Windows: HTML menu bar via `<MenuBar>`.

On KDE, even in `chrome: 'custom'`, SSD is intact and we render no HTML menu bar (the OS app menu protocol takes over).

## Custom-chrome menu bar (Win/Linux)

`<MenuBar>` is the plugin's value-add. The component:

1. Reads the same `MenuSchema` the consumer passed to `menu.applyDeclarative`. (The schema is stored in React context; see [13-custom-chrome-components task](../tasks/13-custom-chrome-components.md).)
2. Renders an HTML menu bar with platform-flavored tokens (Win 11 Fluent-y, Linux Adwaita-y).
3. On click of a top-level item, opens a `<Popover>` (Floating UI, [10-components.md](./10-components.md)) showing the submenu.
4. Selection of a leaf item dispatches `native-ui://menu-action` with the same `{ id, checked? }` shape — *single source of truth* for menu actions, regardless of OS.

Accessibility:

- `role="menubar"` on the bar, `role="menuitem"` on items, `role="menu"` on submenus.
- Keyboard: arrow keys, Home/End, type-ahead (critical and frequently missed), Alt to focus the menu, Esc to dismiss.
- `aria-haspopup="menu"` on top-level items that have submenus.
- Focus ring meets `forced-colors: active` — uses `outline` not `box-shadow`.

We use Zag.js's `menu` machine (or Bits UI's `Menu`) for the behavior layer where possible; this stays consistent with the v1.0 component plan in [10-components.md](./10-components.md).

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
