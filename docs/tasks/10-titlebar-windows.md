---
status: complete
phase: chrome
depends-on: ["04"]
implements:
  - ../design/04-platform-windows.md
  - ../design/06-chrome-modes.md
---

# 10 — `chrome.applyTitleBar` — Windows native path

## Goal

Implement the Windows half of `chrome_apply_titlebar`. After this task, calling the command on Windows configures the window's titlebar mode. Snap Layouts hit-testing (the boss fight) is deferred to [task 14](./14-windows-snap-layouts.md) — this task only handles the boundary cases.

## Steps

1. **Platform module**
   `src/platform/windows.rs`:
   ```rust
   use windows::Win32::Foundation::HWND;
   use windows::Win32::Graphics::Dwm::{
       DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_BORDER_COLOR,
   };
   use windows::Win32::UI::WindowsAndMessaging::{
       SetMenu, SetWindowPos, SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_NOACTIVATE,
   };

   const DWMWA_COLOR_NONE: u32 = 0xFFFFFFFE;

   pub fn apply_titlebar<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       opts: &TitleBarOptions,
       theme: ColorScheme,
   ) -> Result<TitleBarApplied> {
       let hwnd = HWND(window.hwnd().map_err(PluginError::from)?.0);

       unsafe {
           // Always set immersive dark mode FIRST per Win 11 ordering rule.
           let dark = matches!(theme, ColorScheme::Dark);
           let dark_bool: i32 = dark.into();
           let _ = DwmSetWindowAttribute(
               hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE,
               &dark_bool as *const _ as *const _, size_of::<i32>() as u32,
           );

           // Border color in dark mode: prevent Win 11 default light-grey border.
           let _ = DwmSetWindowAttribute(
               hwnd, DWMWA_BORDER_COLOR,
               &DWMWA_COLOR_NONE as *const _ as *const _, size_of::<u32>() as u32,
           );

           match opts.style {
               TitleBarStyle::Native => {
                   // Native chrome — OS draws everything. Just kick a frame change to redraw.
                   SetWindowPos(hwnd, None, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)?;
               }
               TitleBarStyle::Overlay | TitleBarStyle::Transparent => {
                   // Custom chrome path — full HWND subclass + WM_NCCALCSIZE / WM_NCHITTEST
                   // is installed by task 14. This task no-ops here so we don't break the
                   // window in a state that 14 hasn't installed yet.
                   //
                   // For now: emit a tracing::info! and return.
                   tracing::info!(
                       "chrome.applyTitleBar overlay/transparent on Windows requires task 14 \
                        (Snap Layouts subclass) to be present. Currently a no-op."
                   );
               }
           }
       }

       Ok(TitleBarApplied {
           style: opts.style,
           inset: opts.inset,
           transparent: opts.transparent.unwrap_or(false),
       })
   }
   ```

2. **Theme parameter**
   `apply_titlebar` on Windows needs the current theme so it can set `DWMWA_USE_IMMERSIVE_DARK_MODE` correctly. Have `commands.rs` read the current snapshot and pass it:
   ```rust
   #[tauri::command]
   pub async fn chrome_apply_titlebar<R: Runtime>(
       app: AppHandle<R>,
       opts: TitleBarOptions,
   ) -> Result<TitleBarApplied> {
       let label = opts.label.clone().unwrap_or_else(|| "main".into());
       let window = app.get_webview_window(&label).ok_or(PluginError::WindowNotFound(label))?;
       let snap = platform::theme_snapshot();
       let applied = platform::apply_titlebar(&window, &opts, snap.scheme)?;
       app.emit("native-ui://chrome-changed", &applied)?;
       Ok(applied)
   }
   ```

3. **Theme-changed reaction**
   In [task 06](./06-signal-subscriptions.md)'s subscription, after firing `native-ui://theme-changed`, also re-apply `DWMWA_USE_IMMERSIVE_DARK_MODE` to all known windows (so the titlebar dark-mode follows the system).

   Add `platform::reapply_titlebar_theme(app, scheme)` and wire it into the theme-change handler.

4. **Menu suppression for `chrome: 'custom'`**
   In `chrome: 'custom'` mode the OS-drawn menu must be suppressed. After [task 14](./14-windows-snap-layouts.md) installs the subclass, the subclass owns this. For *now* (this task), `style: 'overlay' | 'transparent'` is documented as "incomplete; see task 14."

   We do NOT call `SetMenu(hwnd, NULL)` here because the OS menu and the subclass interact — both must be coherent.

5. **Linux placeholder**
   `src/platform/linux.rs`:
   ```rust
   pub fn apply_titlebar<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       opts: &TitleBarOptions,
       _theme: ColorScheme,
   ) -> Result<TitleBarApplied> {
       let de = detect_de();
       if matches!(opts.style, TitleBarStyle::Overlay | TitleBarStyle::Transparent) && supports_csd(&de) {
           // gtk_window.set_titlebar(None) — task to refine in v1.1
           tracing::warn!("chrome.applyTitleBar on Linux is best-effort until v1.1");
       }
       Ok(TitleBarApplied {
           style: opts.style,
           inset: opts.inset,
           transparent: opts.transparent.unwrap_or(false),
       })
   }
   ```

6. **Tests**
   - Rust integration test (cfg `target_os = "windows"`):
     - Apply `style: 'native'` on a window. Read `DWMWA_USE_IMMERSIVE_DARK_MODE` via `DwmGetWindowAttribute` (we may need to add this to the manifest) — assert it's `1` after a dark-theme system reading.
   - Manual smoke test: in dark mode, the Win 11 titlebar of the kitchen-sink should render dark after `chrome.applyTitleBar({ style: 'native' })`.

## Acceptance criteria

- [ ] On Windows, `chrome_apply_titlebar({ style: 'native' })` triggers `SWP_FRAMECHANGED` and applies `DWMWA_USE_IMMERSIVE_DARK_MODE` based on current theme.
- [ ] On Win 11, `DWMWA_BORDER_COLOR` is set to `NONE` so dark-mode windows don't show a light-grey border.
- [ ] Theme change events re-apply the immersive dark-mode flag.
- [ ] `style: 'overlay'` or `'transparent'` on Windows emits `tracing::info!` warning that task 14 is required, but still returns `Ok`.
- [ ] On Linux, the command no-ops with a `tracing::warn!` for non-MVP scope.
- [ ] `cargo test --workspace` passes including the cfg-gated Windows integration test.

## Out of scope

- HWND subclass for `WM_NCHITTEST` / `WM_NCCALCSIZE` — [task 14](./14-windows-snap-layouts.md).
- Snap Layouts hover handling — [task 14](./14-windows-snap-layouts.md).
- Mica / Acrylic backdrop — [task 11](./11-applybackdrop.md).

## Notes

- `DWMWA_USE_IMMERSIVE_DARK_MODE` is value `20` on Windows 10 build 19041+ and value `19` on builds before. The `windows` crate's enum handles this — but check for `E_INVALIDARG` and try the legacy value if needed.
- `SetWindowPos` with `SWP_FRAMECHANGED` is the canonical "redraw the frame" trigger on Windows. Use it sparingly (forces repaint).
- Per saved guidance "two chrome modes, no skin tool" — calling `chrome_apply_titlebar({ style: 'overlay' })` on a window whose `tauri.conf.json` has `decorations: true` is a config error. The Rust side does NOT mutate `decorations` at runtime. The TS adapter's `bootstrap()` asserts the configuration; this command trusts the assertion.
