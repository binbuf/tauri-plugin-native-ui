---
status: draft
---

# 03 — Platform: macOS

## Versions targeted

| OS                    | Status            | Notes                                                                  |
|-----------------------|-------------------|------------------------------------------------------------------------|
| macOS 13 Ventura      | minimum supported | objc2 + window-vibrancy 0.6 known good                                 |
| macOS 14 Sonoma       | full              |                                                                        |
| macOS 15 Sequoia      | full              |                                                                        |
| macOS 26 Tahoe        | full              | Liquid Glass available via `NSGlassEffectView` (private)               |

The crate's `[target.'cfg(target_os = "macos")'.dependencies]` block pins:

```toml
objc2          = "0.6"
objc2-foundation = "0.3"
objc2-app-kit  = "0.3.2"
block2         = "0.6"
window-vibrancy = "0.6"
```

The deprecated `objc` and `cocoa` crates are not used (servo/core-foundation-rs#731). The Tauri ecosystem (`wry` #1239, `tray-icon` #172, `window-vibrancy` #150, `global-hotkey` #99, `muda`) has all migrated to objc2; staying on the same crate generation avoids dual-version trait-impl conflicts.

## Threading

All AppKit access happens on the main thread. The pattern:

```rust
app.run_on_main_thread(move || {
    let mtm = MainThreadMarker::new().expect("must be on main thread");
    // ... AppKit calls using `mtm` ...
})?;
```

`run_on_main_thread` is async and returns immediately; if the result is needed back, use a `oneshot::channel`. Helpers in `src/platform/macos.rs` should hide this behind `with_main_thread<R>(f) -> Result<R>`.

## Title bar

### Native chrome (default)

Use Tauri 2.4+'s built-in `titleBarStyle: "Overlay"` + `hiddenTitle: true` + `trafficLightPosition: { x: 19, y: 24 }` config. The Rust equivalent on `WebviewWindowBuilder` is identical. This handles initial positioning. The plugin calls into this from `chrome_apply_titlebar` so the consumer can configure it without touching `tauri.conf.json` (allows runtime branching by app feature).

### Custom chrome

For `chrome: 'custom'` mode, the consumer's `tauri.conf.json` declares `decorations: false`. The plugin still calls `chrome_apply_titlebar` to:
1. Apply `transparent: true` semantics if vibrancy is requested.
2. Position the traffic lights via objc2 (`NSWindow standardWindowButton:`).
3. Install the `NSWindowDelegate` for dynamic re-positioning (see below).

### Dynamic traffic-light re-positioning

The built-in API only sets the *initial* position. Traffic lights re-snap to (0,0) on theme change, fullscreen exit, and certain resize transitions (Tauri Issues #14072, #13790). For dynamic correctness:

```rust
// Sketch — full impl in src/platform/macos.rs (task 12).
use objc2::define_class;
use objc2_app_kit::{NSWindow, NSWindowDelegate, NSWindowButton};

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "NativeUiWindowDelegate"]
    pub struct WindowDelegate;

    unsafe impl NSWindowDelegate for WindowDelegate {
        #[unsafe(method(windowDidExitFullScreen:))]
        fn window_did_exit_full_screen(&self, _notification: &NSNotification) {
            self.reposition_traffic_lights();
        }

        #[unsafe(method(windowDidBecomeMain:))]
        fn window_did_become_main(&self, _notification: &NSNotification) {
            self.reposition_traffic_lights();
        }

        // ... effectiveAppearanceDidChange, windowDidResize, ...
    }
);
```

Re-positioning math walks `[NSWindow standardWindowButton:NSWindowCloseButton]` (and miniaturize, zoom) and resets each button's `frame.origin` to the configured inset. Reference: `tauri-plugin-decorum`, `tauri-plugin-trafficlights-positioner` — both should be referenced as prior art and partially absorbed.

Note: never replace the AppKit close/min/zoom buttons with HTML even in custom mode. They are real `NSButton`s with VoiceOver and Mission-Control affordances; the plugin re-positions and restyles via the system's `appearance` rather than re-rendering them.

## Backdrop / vibrancy

`window-vibrancy 0.6` provides:

- All 19 `NSVisualEffectMaterial` variants (`Sidebar`, `WindowBackground`, `HudWindow`, `Sheet`, `Selection`, `Menu`, `Popover`, `Titlebar`, `HeaderView`, `UnderWindowBackground`, `UnderPageBackground`, etc.)
- macOS 26 (Tahoe) `NSGlassEffectView` for Liquid Glass.

Requirements:

1. `tauri.conf.json` → `app.macOSPrivateApi: true`.
2. Cargo feature `macos-private-api` on the host crate's `tauri` dependency. (Issue #11142 — they MUST match.)
3. The window must be `transparent: true` and the page must set `html, body { background: transparent }`.

### App Store eligibility and "safe mode"

Apps using `macOSPrivateApi: true` will pass notarization but will be **rejected from the Mac App Store**. The plugin handles this with two paths:

| Mode                                         | Path                                                                 |
|----------------------------------------------|----------------------------------------------------------------------|
| `Builder::new()` (default; private API on)   | Calls into `window-vibrancy` and applies `NSVisualEffectView`        |
| `Builder::new().safe_mode(true)` (private API off) | Adds a CSS class `.nui-backdrop-{type}` on `<html>`; tokens supply `backdrop-filter: blur(50px) saturate(180%)` etc. |

The Rust side detects `safe_mode` from the builder; the JS side respects a `chrome_apply_backdrop` response that includes `{ applied: 'native' | 'css-fallback' }` so consumers can branch on it for diagnostics. See [11-applybackdrop task](../tasks/11-applybackdrop.md).

## Accent color

WKWebView does not expose `AccentColor` system colors (Tauri Issue #8590). The plugin reads the value natively and pushes it as a CSS custom property:

```rust
// Sketch
let accent = unsafe { NSColor::controlAccentColor(mtm) };
let rgba = accent.usingColorSpace(NSColorSpace::sRGBColorSpace())
    .map(|c| (c.redComponent(), c.greenComponent(), c.blueComponent(), c.alphaComponent()));
```

Subscribe to `NSSystemColorsDidChangeNotification` via `NSDistributedNotificationCenter` and re-emit `native-ui://accent-changed` to JS. The CSS variable is `--nui-accent` (rgba) plus `--nui-accent-{r,g,b}` channels for alpha-mixing.

## Reduced motion / contrast

`NSWorkspace.shared.accessibilityDisplayShouldReduceMotion` and `accessibilityDisplayShouldIncreaseContrast` are read at startup; subscribe to `NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification` for changes. Each fans out to `native-ui://reduced-motion-changed` and `native-ui://contrast-changed`.

## Menu bar

The macOS global menu bar is owned by `NSApplication`, rendered by the system at the top of the screen, and there is **no public or private API to replace it with HTML**. Trying to redraw it is the canonical "uncanny valley" trap. The plugin uses `tauri::menu` (which wraps `muda`) and provides the [declarative reconciler](./07-menu-and-tray.md) on top — the JSON schema becomes a real `NSMenu`.

`menu.setAsAppMenu()` is what registers it. `setAsWindowMenu` is a no-op on macOS — the menu is app-wide. **Custom menu bar on macOS is not supported even in `chrome: 'custom'` mode.** Custom mode customizes the *titlebar*, not the global menu.

VoiceOver expects real `NSMenuItem`s. Custom HTML menus break the menu rotor (`VO+M`) and don't integrate with the ⌃F2 menu-bar focus shortcut. We don't ship them.

## SF Pro and SF Symbols

Cannot be redistributed. References (verbatim quotes in `THIRD_PARTY_LICENSES.md`):

- **SF Pro**: *"You may not embed the Apple Font in any software programs or other products."* (Apple SF Font License)
- **SF Symbols**: *"You may not use SF Symbols — or glyphs that are substantially or confusingly similar — in your app icons, logos."* (SF Symbols license)

On macOS the system has the font; we *reference* it without shipping:

```css
font-family: -apple-system, "SF Pro Text", "SF Pro Display", system-ui, sans-serif;
```

For icons we do not attempt SF Symbol rendering. We bundle Phosphor (MIT, six weights — closest visual analog) and runtime-detect SF Symbols only as a *replacement guess* (font-face check) without ever shipping a glyph. See [09-icons.md](./09-icons.md).

## NativeIcon predefined-item

`tauri::menu::IconMenuItem::NativeIcon` exposes runtime NSImage names that Apple ships as part of the system: `AddTemplate`, `BookmarksTemplate`, `CautionTemplate`, `ColorPanel`, `ComputerTemplate`, `EnterFullScreenTemplate`, `ExitFullScreenTemplate`, `FolderBurnable`, `FolderSmart`, `FollowLinkFreestandingTemplate`, `FontPanel`, `GoLeftTemplate`, `GoRightTemplate`, `Home`, `IChatTheaterTemplate`, `LockLockedTemplate`, `LockUnlockedTemplate`, `MenuMixedStateTemplate`, `MenuOnStateTemplate`, `MobileMe`, `MultipleDocuments`, `Network`, `Path`, `PreferencesGeneral`, etc. The reconciler maps `iconName: 'preferences-general'` to `NativeIcon::PreferencesGeneral` automatically when the consumer is on macOS.

## Hard problems

### 1. Rubber-band scroll

Cannot be replicated in WKWebView via CSS. `overscroll-behavior: none` partially suppresses the root document since Safari 16. To **disable** native bounce we'd reach into the `WKWebView`'s `NSScrollView` via objc2 and set `verticalScrollElasticity = .none`. Tauri/wry doesn't expose this (wry#557 still open). **Decision: don't simulate. Document the constraint.** A future option is to expose a Rust API to disable, behind an explicit opt-in.

### 2. System accent color via WKWebView

See [#accent-color](#accent-color). No `AccentColor` keyword path exists; we read natively and push as a CSS variable.

### 3. VoiceOver expects native menus

See [#menu-bar](#menu-bar). All menu-shaped surfaces use real `NSMenu` via `tauri::menu`. Custom HTML menus are reserved for app-specific overlays (command palettes, popovers) that aren't menus semantically.

### 4. Liquid Glass on macOS 26

`NSGlassEffectView` (private) is exposed by `window-vibrancy 0.6.x`. Same private-API caveat as vibrancy: incompatible with App Store distribution. Safe-mode falls back to a heavier CSS `backdrop-filter` mix.

## Error handling specifics

- If `safe_mode = true` and `chrome_apply_backdrop({ type: 'vibrancy' })` is called: the Rust side returns `{ applied: 'css-fallback' }` and emits a `tracing::warn!` with the explanation. We do **not** error — the call succeeded, just via the fallback path.
- If a window is destroyed mid-transition (e.g., during fullscreen exit), the `NSWindowDelegate` re-positioning callback no-ops gracefully via a `Weak<NSWindow>` upgrade check.
- If `objc2`'s `MainThreadMarker::new()` fails (we're not on main thread), the command returns `PluginError::Platform("must be on main thread")` rather than panicking.

## Open questions

- Whether to absorb `tauri-plugin-trafficlights-positioner` source directly (with attribution) or just reference its approach. Lean toward our own implementation, since the public API contract is materially different.
- How to handle `effectiveAppearanceDidChange` interleaving with `theme.subscribe`'s `native-ui://theme-changed` event ordering (race: theme event must fire *before* the JS layout that depends on it). Solution: emit theme change synchronously on the main thread before yielding, then let the delegate re-position.
