---
status: complete
phase: chrome
depends-on: ["09", "10"]
implements:
  - ../design/03-platform-macos.md
  - ../design/04-platform-windows.md
  - ../design/06-chrome-modes.md
---

# 11 — `chrome.applyBackdrop` — vibrancy / Mica / Acrylic

## Goal

Implement `chrome_apply_backdrop` that wraps `window-vibrancy` on macOS and Windows, with a CSS `backdrop-filter` "safe mode" fallback for App-Store-eligible builds and Win 10. After this task, the kitchen-sink can flip Mica / Acrylic / vibrancy on the live window.

## Steps

1. **Models**
   `src/models.rs`:
   ```rust
   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct BackdropOptions {
       pub r#type: BackdropType,
       /// macOS only — defaults to WindowBackground.
       pub material: Option<VibrancyMaterial>,
       /// Win 11 22H2+ — defaults to false.
       pub dark: Option<bool>,
       pub label: Option<String>,
   }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
   #[serde(rename_all = "kebab-case")]
   pub enum BackdropType {
       None,
       Mica,
       Acrylic,
       Tabbed,        // Win 11 — Mica Alt
       Vibrancy,      // macOS
       LiquidGlass,   // macOS 26+
   }

   /// Subset of NSVisualEffectMaterial that we expose. (Add more as needed.)
   #[derive(Debug, Clone, Copy, Serialize, Deserialize)]
   #[serde(rename_all = "kebab-case")]
   pub enum VibrancyMaterial {
       WindowBackground,
       Sidebar,
       HeaderView,
       HudWindow,
       Sheet,
       Selection,
       Menu,
       Popover,
       Titlebar,
       UnderWindowBackground,
       UnderPageBackground,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct BackdropApplied {
       pub r#type: BackdropType,
       /// "native" if using window-vibrancy, "css-fallback" if using CSS backdrop-filter,
       /// "noop" if unsupported on this OS/version.
       pub applied: AppliedKind,
   }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize)]
   #[serde(rename_all = "kebab-case")]
   pub enum AppliedKind { Native, CssFallback, Noop }
   ```

2. **macOS implementation**
   `src/platform/macos.rs`:
   ```rust
   use window_vibrancy::{
       apply_vibrancy, clear_vibrancy, NSVisualEffectMaterial, NSVisualEffectState,
   };

   pub fn apply_backdrop<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       opts: &BackdropOptions,
       safe_mode: bool,
   ) -> Result<BackdropApplied> {
       if safe_mode || cfg!(not(feature = "macos-private-api")) {
           // CSS fallback path — emit an event the JS adapter consumes to set
           // a class on <html>. We do not touch AppKit.
           return Ok(BackdropApplied { r#type: opts.r#type, applied: AppliedKind::CssFallback });
       }

       use BackdropType::*;
       window.app_handle().run_on_main_thread_sync(move || -> Result<BackdropApplied> {
           let raw = window.ns_window().map_err(PluginError::from)?;
           let ns_window: *mut objc2_app_kit::NSWindow = raw as _;

           match opts.r#type {
               None => {
                   clear_vibrancy(ns_window).map_err(|e| PluginError::Platform(e.to_string()))?;
                   Ok(BackdropApplied { r#type: None, applied: AppliedKind::Native })
               }
               Vibrancy => {
                   let material = match opts.material.unwrap_or(VibrancyMaterial::WindowBackground) {
                       VibrancyMaterial::WindowBackground       => NSVisualEffectMaterial::WindowBackground,
                       VibrancyMaterial::Sidebar                => NSVisualEffectMaterial::Sidebar,
                       VibrancyMaterial::HeaderView             => NSVisualEffectMaterial::HeaderView,
                       VibrancyMaterial::HudWindow              => NSVisualEffectMaterial::HudWindow,
                       VibrancyMaterial::Sheet                  => NSVisualEffectMaterial::Sheet,
                       VibrancyMaterial::Selection              => NSVisualEffectMaterial::Selection,
                       VibrancyMaterial::Menu                   => NSVisualEffectMaterial::Menu,
                       VibrancyMaterial::Popover                => NSVisualEffectMaterial::Popover,
                       VibrancyMaterial::Titlebar               => NSVisualEffectMaterial::Titlebar,
                       VibrancyMaterial::UnderWindowBackground  => NSVisualEffectMaterial::UnderWindowBackground,
                       VibrancyMaterial::UnderPageBackground    => NSVisualEffectMaterial::UnderPageBackground,
                   };
                   apply_vibrancy(ns_window, material, Some(NSVisualEffectState::Active), None)
                       .map_err(|e| PluginError::Platform(e.to_string()))?;
                   Ok(BackdropApplied { r#type: Vibrancy, applied: AppliedKind::Native })
               }
               LiquidGlass => {
                   // Requires macOS 26+ and window-vibrancy 0.6.x's NSGlassEffectView path.
                   // Falls through to CssFallback if version check fails.
                   if platform_info().version_major() < 26 {
                       return Ok(BackdropApplied { r#type: LiquidGlass, applied: AppliedKind::CssFallback });
                   }
                   // ... apply NSGlassEffectView via window-vibrancy
                   Ok(BackdropApplied { r#type: LiquidGlass, applied: AppliedKind::Native })
               }
               Mica | Acrylic | Tabbed => {
                   Err(PluginError::Unsupported("Mica/Acrylic/Tabbed are Windows only"))
               }
           }
       })
   }
   ```

3. **Windows implementation**
   `src/platform/windows.rs`:
   ```rust
   use window_vibrancy::{
       apply_mica, apply_acrylic, apply_tabbed, clear_mica, clear_acrylic, clear_tabbed,
   };

   pub fn apply_backdrop<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       opts: &BackdropOptions,
       _safe_mode: bool,
   ) -> Result<BackdropApplied> {
       let hwnd = HWND(window.hwnd().map_err(PluginError::from)?.0);

       use BackdropType::*;
       let info = platform_info();
       match opts.r#type {
           None => {
               unsafe {
                   let _ = clear_mica(hwnd);
                   let _ = clear_acrylic(hwnd);
                   let _ = clear_tabbed(hwnd);
               }
               Ok(BackdropApplied { r#type: None, applied: AppliedKind::Native })
           }
           Mica => {
               if !info.supports_mica {
                   return Ok(BackdropApplied { r#type: Mica, applied: AppliedKind::CssFallback });
               }
               unsafe { apply_mica(hwnd, opts.dark).map_err(|e| PluginError::Platform(e.to_string()))? };
               Ok(BackdropApplied { r#type: Mica, applied: AppliedKind::Native })
           }
           Acrylic => {
               if !info.supports_acrylic {
                   return Ok(BackdropApplied { r#type: Acrylic, applied: AppliedKind::CssFallback });
               }
               unsafe { apply_acrylic(hwnd, None).map_err(|e| PluginError::Platform(e.to_string()))? };
               Ok(BackdropApplied { r#type: Acrylic, applied: AppliedKind::Native })
           }
           Tabbed => {
               if !info.supports_mica { // Tabbed is 22H2+ same as Mica
                   return Ok(BackdropApplied { r#type: Tabbed, applied: AppliedKind::CssFallback });
               }
               unsafe { apply_tabbed(hwnd, opts.dark).map_err(|e| PluginError::Platform(e.to_string()))? };
               Ok(BackdropApplied { r#type: Tabbed, applied: AppliedKind::Native })
           }
           Vibrancy | LiquidGlass => {
               Err(PluginError::Unsupported("Vibrancy/LiquidGlass are macOS only"))
           }
       }
   }
   ```

4. **Linux**
   No-op — returns `BackdropApplied { applied: AppliedKind::Noop }`.

5. **Tauri command**
   ```rust
   #[tauri::command]
   pub async fn chrome_apply_backdrop<R: Runtime>(
       app: AppHandle<R>,
       state: tauri::State<'_, PluginState>,
       opts: BackdropOptions,
   ) -> Result<BackdropApplied> {
       let label = opts.label.clone().unwrap_or_else(|| "main".into());
       let window = app.get_webview_window(&label).ok_or(PluginError::WindowNotFound(label))?;
       let applied = platform::apply_backdrop(&window, &opts, state.safe_mode)?;
       app.emit("native-ui://chrome-changed", &applied)?;
       Ok(applied)
   }
   ```
   `PluginState` is a small struct stored in `tauri::Manager::manage()` carrying `safe_mode: bool`.

6. **JS binding + CSS fallback**
   `packages/tauri-bindings/src/chrome.ts`:
   ```ts
   export function chromeApplyBackdrop(opts: BackdropOptions): Promise<BackdropApplied> {
     return invoke<BackdropApplied>("plugin:native-ui|chrome_apply_backdrop", { opts });
   }
   ```

   When the response is `{ applied: 'css-fallback' }`, the React adapter applies a CSS class on `<html>`:
   ```ts
   // In the @native-ui/react bootstrap or chrome helper:
   document.documentElement.classList.add(`nui-backdrop-${opts.type}`);
   ```

   Tokens supply the actual `backdrop-filter`:
   ```css
   :root.nui-backdrop-mica {
     background: var(--nui-color-bg);
     backdrop-filter: blur(50px) saturate(180%);
   }
   :root.nui-backdrop-acrylic {
     background: rgba(255,255,255,0.7);
     backdrop-filter: blur(40px) saturate(150%);
   }
   :root.nui-backdrop-vibrancy {
     background: rgba(255,255,255,0.6);
     backdrop-filter: blur(50px) saturate(180%);
   }
   ```
   Add these to `packages/tokens/dist/css/backdrop-fallback.css` and include in the aggregator.

7. **Build-time warning**
   `build.rs` for the plugin checks: if `feature = "macos-private-api"` is enabled AND consumer's `tauri.conf.json` has `macOSPrivateApi: true` (we can't read consumer config from a plugin's `build.rs`, so we just emit a `cargo:warning=` if the feature is on):
   ```rust
   if cfg!(feature = "macos-private-api") {
       println!("cargo:warning=tauri-plugin-native-ui: `macos-private-api` feature is enabled. Apps using this feature are NOT eligible for the Mac App Store. Disable to use safe-mode CSS backdrop instead.");
   }
   ```

## Acceptance criteria

- [ ] On macOS with `macos-private-api` feature on, `chrome_apply_backdrop({ type: 'vibrancy', material: 'sidebar' })` returns `{ applied: 'native' }` and the window shows vibrancy.
- [ ] On macOS in safe mode (or feature off), the same call returns `{ applied: 'css-fallback' }` and the JS layer adds the class.
- [ ] On Win 11 22H2+, `{ type: 'mica', dark: true }` returns `{ applied: 'native' }`.
- [ ] On Win 10, `{ type: 'mica' }` returns `{ applied: 'css-fallback' }`.
- [ ] On Linux, returns `{ applied: 'noop' }`.
- [ ] `chrome_apply_backdrop({ type: 'none' })` clears any prior backdrop.
- [ ] `cargo build --features macos-private-api` emits the `cargo:warning=` about App Store eligibility.
- [ ] CSS fallback classes are defined in `@native-ui/tokens` and visually approximate the native effect on `forced-colors: not-active`.

## Out of scope

- Linux KDE blur — see [05-platform-linux.md § Translucency](../design/05-platform-linux.md#translucency-skip-linux).
- Per-monitor backdrop variation — Tauri's window is monitor-scoped already; nothing extra here.

## Notes

- `apply_acrylic` in `window-vibrancy 0.6` accepts an optional accent-color tint. We pass `None` for now; expose later if consumers want.
- Mica is essentially free; Acrylic is heavy. The CSS fallback for Acrylic on Win 10 is a `backdrop-filter` blur, which can also be heavy in WebView2; document accordingly.
- The `@native-ui/react` adapter exposes a `chromeApplyBackdrop()` wrapper that *also* applies the CSS fallback class on success regardless of `applied` kind, so consumers don't need to branch:
  ```ts
  const result = await chromeApplyBackdrop(opts);
  document.documentElement.dataset.backdrop = opts.type;
  if (result.applied !== "native") document.documentElement.classList.add(`nui-backdrop-${opts.type}`);
  ```
