---
status: draft
---

# 10 — Components

This doc covers both the **MVP** chrome-only components and the **v1.0** roadmap components. The MVP scope is intentionally tight (per [00-overview.md § MVP definition](./00-overview.md#mvp-definition-v0x)). Everything else is documented here so the architecture is explicit, but does not ship in MVP.

## Behavior layer

For v1.0 components and beyond, behavior is implemented as **Zag.js state machines** in `@native-ui/core`. React and (later) Svelte adapters import the machines and project them into framework-native APIs. This is the only architecture that gives uniform behavior across both frameworks without doubling code — Ark UI uses the same approach.

For MVP, only chrome components ship and Zag.js is *not* a dependency yet. The state-machine layer becomes a hard dependency in v1.0 when components like Sheet/Popover/Tooltip arrive.

Where Zag.js doesn't cover a behavior, fall back to:

- `react-aria-components` in the React adapter (gold-standard a11y, React-only)
- `bits-ui` / `melt-ui` in the Svelte adapter (Svelte-equivalent)

We accept that the two frameworks may have slightly different a11y backings under identical APIs. We do **not** use Radix in the React adapter — it duplicates much of what react-aria does with worse i18n and screen-reader testing.

## MVP components — `chrome: 'custom'` only

These components exist in `@native-ui/react` and render the platform-skinned chrome. In `chrome: 'native'` they all return `null`.

### `<Titlebar>`

The container. Lays out the drag region + caption buttons + optional consumer-supplied content (centered title, IDE-style tabs, command palette, etc.).

```tsx
<Titlebar>
  <Titlebar.LeftSlot>
    <TrafficLights />              {/* macOS only */}
  </Titlebar.LeftSlot>
  <Titlebar.CenterSlot>
    <span>{document.title}</span>
  </Titlebar.CenterSlot>
  <Titlebar.RightSlot>
    <WindowControls />              {/* Win/Linux only */}
  </Titlebar.RightSlot>
</Titlebar>
```

Layout responsibilities:

- Sets the consumer-side height (default 38px on macOS, 32px on Windows, 46px on Adwaita; consumer can override via CSS variable `--nui-titlebar-height`).
- Renders the drag region as the background (Issue #9901 workaround).
- Forwards click events on the drag region to the OS via `data-tauri-drag-region`.
- Listens to `native-ui://caption-hover` and forwards `data-caption-hover` to children.

Accessibility:

- `role="banner"` (HTML5 `<header>` semantic).
- Children should set `aria-label` where needed.
- Focus order: skip-link first, then app content (titlebar contents are not in tab order by default).

### `<WindowControls>`

The min/max/close cluster. Per-platform skin:

- Windows: 46×32px three-button cluster on the right.
- macOS: not used (use `<TrafficLights>`). On macOS this returns `null`.
- Linux Adwaita: GNOME-style three-button cluster on the right (some users configure them to be on the left via `gtk-decoration-layout` — read `gsettings get org.gnome.desktop.wm.preferences button-layout` if accessible, else default to right).

Each button:
- `<button aria-label="Minimize">` (real `<button>`, not div with role)
- Receives `native-ui://caption-hover` state via parent context
- On click: dispatches the appropriate Rust call (`window.minimize()`, `window.toggleMaximize()`, `window.close()`) — but on Windows in `chrome: 'custom'` mode, the click *also* needs to forward to the HWND subclass for snap-menu correctness. The component handles this internally.

### `<TrafficLights>`

macOS-only. Renders nothing on Windows/Linux. In macOS:

- Returns `null` always — the *real* AppKit close/min/zoom buttons are positioned by the plugin (`chrome.applyTitleBar` calls `[NSWindow standardWindowButton:]` and re-positions). The plugin does not render HTML traffic lights.
- The component still exists in the API surface for layout purposes: it consumes the right amount of space so consumers can lay out a titlebar with `<TrafficLights />` + content + content. Internally it renders an empty `<div style={{ width: 78, height: 16, marginLeft: 19, marginTop: 24 }}>` (matching the AppKit defaults) and the real buttons sit over it. This is the recommended Apple HIG pattern: `tauri-plugin-trafficlights-positioner` does the same.

If the user really wants HTML-rendered traffic lights, `<TrafficLights variant="html" />` opt-in renders three CSS circles. **Strongly discouraged** because of the rotor/keyboard issues — see [03-platform-macos.md § VoiceOver](./03-platform-macos.md#3-voiceover-expects-native-menus). Documented as "advanced; understand the trade-off."

### `<DragRegion>`

The Issue #9901 workaround. An absolutely-positioned `<div data-tauri-drag-region />` covering the titlebar background, with `pointer-events: auto`. Caption buttons sit above with `z-index: 1`.

Used internally by `<Titlebar>`; rarely needed standalone, but exposed for apps that build their own titlebar shell.

### `<MenuBar>`

Custom-chrome HTML menu bar (Win/Linux only). See [07-menu-and-tray.md § custom-chrome menu bar](./07-menu-and-tray.md#custom-chrome-menu-bar). Reads the same `MenuSchema` the consumer passed to `menu.applyDeclarative`. Returns `null` on macOS (global menu always native) and on Linux KDE (SSD intact). Returns `null` in `chrome: 'native'`.

## v1.0 components

Documented here for architecture continuity. Implementation is post-MVP and will require Zag.js or equivalent. Each entry is the platform decision matrix. Components are grouped by behavioral cohesion, not visual similarity.

### Navigation

These components anchor the user's position and primary navigation within the app window.

#### Sidebar
HTML with platform tokens. macOS: translucent via `NSVisualEffectMaterial::Sidebar` applied to the host window, with the HTML left-edge laid out transparent so vibrancy shows through. Windows: tokens for the Fluent 2 navigation pane. Linux: Adwaita `--sidebar-bg-color` + `AdwNavigationSplitView` semantics.

#### Toolbar
HTML. macOS unified-toolbar + segmented-control; Win 11 command-bar; Adwaita `AdwHeaderBar` start/center/end slot.

#### Breadcrumbs
HTML. Platform-appropriate separator (chevron on macOS/Windows, slash on Adwaita). `aria-label="Breadcrumb"` + `aria-current="page"` on last item. See open question below on whether this merits its own component vs a `<Toolbar>` content slot.

### Overlays

These components float above page content and require pointer/focus management.

#### Slide-out sheets
HTML. Spring-animated entry. macOS: `cubic-bezier(0.16, 1, 0.3, 1)` 400ms. Windows: Fluent `decelerateMid` 250ms. Linux: Adwaita `AdwDialog` semantics. `role="dialog"` + `aria-modal="true"` + `inert` on background.

#### Toasts
HTML. Adwaita `AdwToast` bottom-stacked, Fluent 2 right-stacked, macOS HUD center-bottom. Single timer-driven dismissal with hover-pause. `aria-live="polite"`.

#### Tooltips
HTML, headless from Floating UI. Honors system tooltip-delay (~500ms default). `role="tooltip"` + `aria-describedby` linking.

#### Context menus
**Native** via `tauri::menu::Menu::popup()` on macOS (VoiceOver/menu-rotor integration mandatory). **Hybrid** on Windows/Linux — HTML for in-app needs (e.g., editor right-click), native for system-shaped contexts. Plugin exposes both APIs; consumer chooses.

#### Popups / popovers
HTML headless via Floating UI; CSS Anchor Positioning where the webview supports it (WebView2 ✅, WKWebView 17.4+ ✅, WebKitGTK 2.46+ ⚠️ partial).

### Layout

These components control spatial division of the window interior.

#### Status bar
HTML across platforms. Adwaita's `AdwToolbarView` bottom slot, Win 11's status-strip pattern, macOS HUD-style at the bottom. CSS-only; respects platform tokens.

#### Resizable panes
HTML. Pointer-events on draggable separators. Persistent layout via `tauri-plugin-window-state` + per-pane localStorage. Honors `prefers-reduced-motion` on snap-to-position.

### Data Display

These components render lists, trees, and indicators.

#### Tree view
HTML virtualized with `@tanstack/react-virtual`. Flatten on render; `aria-tree` + `aria-treeitem` + `aria-expanded`. Keyboard: arrow keys, Home/End, type-ahead.

#### List view
HTML virtualized. `role="listbox"` for selection lists; plain `<ul>` for navigation. Multiple selection via `aria-multiselectable`. Cmd+A on macOS, Ctrl+A on Windows/Linux.

#### Progress bars
HTML. Determinate via CSS `width` transition; indeterminate via CSS animation (no JS). macOS pinstripe/aqua, Win 11 Fluent gradient, Adwaita flat. Prefer `<progress>` element unless styling requirements force `role="progressbar"` `<div>`.

#### Spinners
HTML CSS-only. Per-platform: macOS `NSProgressIndicator` style (12 lines fading in rotation), Win 11 ring spinner, Adwaita ring. Default 24px. `role="status"` + `aria-label`.

#### Badges
HTML CSS-only.

#### Color pickers
HTML across all three OSes. The native `NSColorPanel` / Win color dialog feel out-of-date and break theming. Headless via `react-aria-components` / Bits UI; styled with platform tokens.

## Components we do *not* ship

- **System tray** — uses Tauri's built-in `tauri::tray::TrayIconBuilder` via the plugin's [declarative reconciler](./07-menu-and-tray.md#tray-reconciler). No HTML facsimile.
- **Notifications** — depend on `tauri-plugin-notification`. No re-implementation.
- **File / folder / save dialogs** — depend on `@tauri-apps/plugin-dialog`. No re-implementation.
- **Print dialogs** — `window.print()` opens the OS print dialog. No re-implementation.
- **Permission prompts** — Mix. Camera/microphone are platform-handled (browser-style consent in WebView2/WKWebView/WebKitGTK). Notification permission flows through `tauri-plugin-notification`. Filesystem permissions are Tauri capabilities (build-time).

## Mini App Gallery

The five mini apps in `examples/` are not toy demos — each is a genuinely usable application built on the plugin. Their primary purpose is to exercise every v1.0 component in a realistic context, giving developers a reference for how each component fits into a real app.

Each app's **signature component** is the one it exercises that no other mini app does as a primary surface:

| App | Signature component | Why |
|---|---|---|
| Calendar | Resizable panes | Sidebar + month/week/day content area, draggable separator |
| Calculator | Toolbar segmented control | Standard/Scientific/Programmer/Currency mode switcher |
| Contacts | List view + Sidebar | Three-pane master-detail with virtualized 10k+ contact list |
| Music Player | Progress bar | Transport scrubber is the primary interactive surface |
| NotePad | Status bar | Line/char/cursor/encoding display is the canonical status-bar showcase |

Design philosophy: each mini app chooses its chrome mode for a real reason — none are arbitrarily assigned. Native chrome for long-session productivity apps (Calendar, Contacts); custom chrome where full vibrancy coverage matters (Calculator, Music Player, NotePad). See [15-mini-apps.md](./15-mini-apps.md) for the full per-app design.

## Third-party plugin showcase

The kitchen-sink and mini apps demonstrate that `tauri-plugin-native-ui` **composes cleanly with the official `tauri-apps/plugins-workspace` ecosystem**. We do not re-wrap any of these plugins; we use them as-is alongside ours.

| Plugin | Showcased in |
|---|---|
| `tauri-plugin-notification` | Calendar — event reminders fire natively even when the window is minimized |
| `tauri-plugin-dialog` | NotePad (open/save), Contacts (vCard import/export) |
| `tauri-plugin-fs` | NotePad (file read/write), Music Player (library folder scan) |
| `tauri-plugin-store` | All five mini apps — settings and state persistence |
| `tauri-plugin-sql` | Contacts (contact DB), Calendar (events DB) — SQLite via migrations |
| `tauri-plugin-clipboard-manager` | Calculator (copy result), NotePad (Edit > Copy/Paste) |
| `tauri-plugin-global-shortcut` | Music Player — media keys work when the window is not focused |
| `tauri-plugin-window-state` | All five mini apps — restore window size and position on relaunch |
| `tauri-plugin-updater` | Kitchen-sink main app — `Help > Check for Updates…` |
| `tauri-plugin-opener` | NotePad — `File > Open File Location` opens Finder/Explorer |

## Headless vs styled

The library ships **styled** components in `@native-ui/react`. The behavior layer (Zag.js state machines in `@native-ui/core`) is consumable directly for apps that want to roll their own styles. We do not ship a separate "headless-only" package — the React/Svelte adapters import the machines and consumers either use the styled components or use the machines directly.

## Component API contract

Each public component:

1. Forwards `ref` to its outermost element (where it makes sense — `<Titlebar>` ref is the `<header>`).
2. Spreads unknown props to the outermost element.
3. Exposes `className` for additional class composition.
4. Uses `data-*` attributes for state (e.g., `data-state="hovered"`, `data-platform="macos"`) so consumers can target with CSS.
5. Avoids inline styles except for dynamic positioning.
6. Doesn't lock layout — consumers can wrap, override flex/grid, etc.

## Platform skinning

Components read `getPlatform()` (and where relevant `getDe()` for Linux) at render time. Branching is explicit and minimal — most platform difference goes through CSS tokens.

```tsx
// Sketch
function WindowControls() {
  const platform = getPlatform();
  if (platform === "macos") return null; // covered by <TrafficLights>
  if (platform === "linux") {
    const de = getDe();
    if (de === "kde-plasma") return null; // SSD intact
  }
  return (
    <div className="nui-window-controls" data-platform={platform}>
      <CaptionButton kind="min" />
      <CaptionButton kind="max" />
      <CaptionButton kind="close" />
    </div>
  );
}
```

## Open questions

- Whether `<TrafficLights variant="html" />` opt-in is worth the maintenance vs deleting it. Lean toward deleting for v1; revisit if community demand.
- Whether `<MenuBar>` should support a "compact" Adwaita variant (3-dot ellipsis menu in header bar instead of menu bar). Probably v1.x.
- Whether to expose Zag.js machines directly or hide them behind opaque components. Lean toward both — `@native-ui/core` exports machines, `@native-ui/react` re-exports adapter hooks (`useToast`, `usePopover`).
- Whether `<Breadcrumbs>` merits its own component or is adequately covered by `<Toolbar>` content slots. Calendar and NotePad both have navigation paths but neither requires standalone breadcrumb state management.
