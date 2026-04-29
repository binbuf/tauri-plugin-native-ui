---
status: complete
phase: chrome
depends-on: ["04"]
implements:
  - ../design/03-platform-macos.md
  - ../design/06-chrome-modes.md
---

# 09 — `chrome.applyTitleBar` — macOS native path

## Goal

Implement the macOS half of `chrome_apply_titlebar`. After this task, calling the command from JS configures the macOS window's titlebar style and traffic-light inset, in both `chrome: 'native'` and `chrome: 'custom'` modes.

The dynamic re-positioning delegate lives in [task 12](./12-macos-traffic-light-delegate.md) — this task only sets the *initial* state.

## Steps

1. **Models**
   `src/models.rs`:
   ```rust
   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct TitleBarOptions {
       pub style: TitleBarStyle,
       pub inset: Option<TrafficLightInset>,
       /// Window label; defaults to the calling window if None.
       pub label: Option<String>,
       /// Required transparency state (Mac vibrancy needs transparent: true).
       pub transparent: Option<bool>,
   }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub enum TitleBarStyle {
       /// macOS native titlebar (default).
       Native,
       /// macOS overlay style with hidden title (for custom-chrome). Equivalent to
       /// titleBarStyle: "Overlay" + hiddenTitle: true in tauri.conf.json.
       Overlay,
       /// Fully removed titlebar — for chrome: 'custom' that doesn't want any
       /// system titlebar artifact. Equivalent to titleBarStyle: "Transparent".
       Transparent,
   }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct TrafficLightInset {
       pub x: f64,
       pub y: f64,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct TitleBarApplied {
       pub style: TitleBarStyle,
       pub inset: Option<TrafficLightInset>,
       pub transparent: bool,
   }
   ```

2. **macOS implementation**
   `src/platform/macos.rs`:
   ```rust
   use objc2::rc::Retained;
   use objc2_app_kit::{NSWindow, NSWindowButton, NSWindowStyleMask};
   use objc2_foundation::NSRect;

   pub fn apply_titlebar<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       opts: &TitleBarOptions,
   ) -> Result<TitleBarApplied> {
       let mtm = window.app_handle().run_on_main_thread_sync(|| {
           let ns_window = unsafe {
               // tauri's WebviewWindow exposes ns_window() returning *mut c_void on macOS.
               let raw = window.ns_window().map_err(PluginError::from)?;
               let ptr: *mut NSWindow = raw as _;
               &*ptr
           };
           let style_mask_change = match opts.style {
               TitleBarStyle::Native      => NSWindowStyleMask::Titled | NSWindowStyleMask::Closable | NSWindowStyleMask::Miniaturizable | NSWindowStyleMask::Resizable,
               TitleBarStyle::Overlay     => NSWindowStyleMask::Titled | NSWindowStyleMask::FullSizeContentView | NSWindowStyleMask::Closable | NSWindowStyleMask::Miniaturizable | NSWindowStyleMask::Resizable,
               TitleBarStyle::Transparent => NSWindowStyleMask::Borderless | NSWindowStyleMask::Resizable,
           };
           unsafe {
               ns_window.setStyleMask(style_mask_change);
               match opts.style {
                   TitleBarStyle::Overlay => {
                       ns_window.setTitlebarAppearsTransparent(true);
                       ns_window.setTitleVisibility(NSWindowTitleVisibility::Hidden);
                   }
                   TitleBarStyle::Native => {
                       ns_window.setTitlebarAppearsTransparent(false);
                       ns_window.setTitleVisibility(NSWindowTitleVisibility::Visible);
                   }
                   TitleBarStyle::Transparent => {
                       // Borderless — no traffic lights.
                   }
               }
               if let Some(transparent) = opts.transparent {
                   ns_window.setOpaque(!transparent);
                   ns_window.setBackgroundColor(if transparent {
                       NSColor::clearColor()
                   } else {
                       NSColor::windowBackgroundColor()
                   });
               }
               if let Some(inset) = opts.inset {
                   reposition_traffic_lights(ns_window, inset);
               }
           }
           Ok(TitleBarApplied {
               style: opts.style,
               inset: opts.inset,
               transparent: opts.transparent.unwrap_or(false),
           })
       })?;
       Ok(mtm)
   }

   unsafe fn reposition_traffic_lights(ns_window: &NSWindow, inset: TrafficLightInset) {
       for kind in [NSWindowButton::Close, NSWindowButton::Miniaturize, NSWindowButton::Zoom] {
           if let Some(button) = ns_window.standardWindowButton(kind) {
               let mut frame = button.frame();
               // Default spacing between buttons is ~20pt; preserve it.
               let dx = match kind {
                   NSWindowButton::Close => 0.0,
                   NSWindowButton::Miniaturize => 20.0,
                   NSWindowButton::Zoom => 40.0,
                   _ => 0.0,
               };
               frame.origin.x = inset.x + dx;
               frame.origin.y = inset.y;
               button.setFrameOrigin(frame.origin);
           }
       }
   }
   ```

3. **Tauri command**
   `src/commands.rs`:
   ```rust
   #[tauri::command]
   pub async fn chrome_apply_titlebar<R: Runtime>(
       app: AppHandle<R>,
       opts: TitleBarOptions,
   ) -> Result<TitleBarApplied> {
       let label = opts.label.clone().unwrap_or_else(|| "main".into());
       let window = app.get_webview_window(&label).ok_or(PluginError::WindowNotFound(label))?;
       let applied = platform::apply_titlebar(&window, &opts)?;
       app.emit("native-ui://chrome-changed", &applied)?;
       Ok(applied)
   }
   ```

4. **Permissions**
   `permissions/chrome.toml`:
   ```toml
   [[permission]]
   identifier = "allow-chrome"
   description = """
   Permits the plugin to mutate native window chrome: title bar style/inset,
   backdrop type, and (Win 11) caption-button rects for Snap Layouts.

   `chrome.applyBackdrop` with type 'vibrancy' or 'liquid-glass' on macOS requires
   the host crate's `tauri` feature `macos-private-api` AND `tauri.conf.json`
   `macOSPrivateApi: true`. Apps with `macOSPrivateApi: true` are NOT eligible for
   the Mac App Store.
   """
   commands.allow = [
     "chrome_apply_titlebar",
     "chrome_apply_backdrop",
     "chrome_set_caption_button_rects",
   ]
   ```

5. **JS binding**
   `packages/tauri-bindings/src/chrome.ts`:
   ```ts
   import { invoke } from "@tauri-apps/api/core";
   import type { TitleBarOptions, TitleBarApplied } from "./types";

   export function chromeApplyTitleBar(opts: TitleBarOptions): Promise<TitleBarApplied> {
     return invoke<TitleBarApplied>("plugin:native-ui|chrome_apply_titlebar", { opts });
   }
   ```

6. **Tests**
   - Rust: integration test in `crates/tauri-plugin-native-ui/tests/titlebar_macos.rs` (cfg-gated `target_os = "macos"`) that:
     - Builds a Tauri test app, applies an Overlay titlebar with inset (19, 24), reads back the traffic-light frame origin via `[NSWindow standardWindowButton:]`, asserts `≈ (19, 24)`.
   - This test is `#[ignore]` by default in CI for non-macOS runners.

## Acceptance criteria

- [ ] On macOS, `chrome_apply_titlebar({ style: 'overlay', inset: { x: 19, y: 24 } })` positions the close button at (19, 24).
- [ ] `style: 'native'` restores `titleVisibility: visible` and `titlebarAppearsTransparent: false`.
- [ ] `style: 'transparent'` removes the titlebar visually (borderless mask).
- [ ] `transparent: true` sets `setOpaque: false` and `setBackgroundColor: clear`.
- [ ] The command emits `native-ui://chrome-changed` with the applied state.
- [ ] All AppKit calls go through the main-thread helper.
- [ ] Calling on Windows or Linux returns `Ok(TitleBarApplied { ... })` with no-op behavior (other tasks fill in).
- [ ] `permissions/chrome.toml` declares `allow-chrome`.

## Out of scope

- Dynamic re-positioning on theme/fullscreen change — [task 12](./12-macos-traffic-light-delegate.md).
- Windows native chrome — [task 10](./10-titlebar-windows.md).
- Snap Layouts subclass — [task 14](./14-windows-snap-layouts.md).
- React `<Titlebar>` component — [task 13](./13-custom-chrome-components.md).
- Vibrancy / Mica / Acrylic — [task 11](./11-applybackdrop.md).

## Notes

- `WebviewWindow::ns_window()` returns `*mut c_void` on macOS; cast to `*mut NSWindow` and re-borrow under the main-thread marker.
- `setStyleMask` is benign for re-application (idempotent). `setTitleVisibility` toggles visibly; the consumer should expect a brief flash on first call if changing from `Visible` to `Hidden`.
- The default tauri 2.4+ overlay style + traffic-light inset is fine if set in `tauri.conf.json` at build time — the runtime command is for apps that want to switch dynamically (e.g., a Settings window with native chrome and a Main window with custom).
