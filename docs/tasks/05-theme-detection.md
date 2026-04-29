---
status: complete
phase: rust-plugin
depends-on: ["04"]
implements:
  - ../design/03-platform-macos.md
  - ../design/04-platform-windows.md
  - ../design/05-platform-linux.md
  - ../design/08-theming.md
---

# 05 — Theme detection (macOS & Windows)

## Goal

Implement `theme_get` returning a `ThemeSnapshot { scheme, accent, contrast, reducedMotion }`. This is a synchronous read; subscription comes in [task 06](./06-signal-subscriptions.md).

This task lands the per-platform readers; the Tauri command and TS surface are the trivial wiring layer.

## Steps

1. **Model**
   `src/models.rs`:
   ```rust
   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct ThemeSnapshot {
       pub scheme: ColorScheme,
       pub accent: AccentColor,
       pub contrast: Contrast,
       pub reduced_motion: bool,
   }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
   #[serde(rename_all = "lowercase")]
   pub enum ColorScheme { Light, Dark }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
   #[serde(rename_all = "lowercase")]
   pub enum Contrast { Standard, Increased }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct AccentColor {
       pub rgba: [u8; 4],
       /// Linux GNOME: optional name from accent-color portal (e.g. "blue").
       pub name: Option<String>,
   }
   ```

2. **macOS reader**
   `src/platform/macos.rs`:
   ```rust
   pub fn theme_snapshot() -> ThemeSnapshot {
       crate::with_main_thread(|mtm| {
           let scheme = read_color_scheme(mtm);
           let accent = read_accent(mtm);
           let contrast = read_contrast();
           let reduced_motion = read_reduced_motion();
           ThemeSnapshot { scheme, accent, contrast, reduced_motion }
       }).unwrap_or_else(|_| default_snapshot())
   }

   fn read_color_scheme(mtm: MainThreadMarker) -> ColorScheme {
       let app = NSApplication::sharedApplication(mtm);
       let appearance = unsafe { app.effectiveAppearance() };
       // Match against NSAppearanceNameDarkAqua / NSAppearanceNameAqua
       if appearance.name().to_string().contains("Dark") { ColorScheme::Dark } else { ColorScheme::Light }
   }

   fn read_accent(mtm: MainThreadMarker) -> AccentColor {
       let color = unsafe { NSColor::controlAccentColor() };
       let srgb = unsafe { color.colorUsingColorSpace(NSColorSpace::sRGBColorSpace()) }
           .unwrap_or_else(|| unsafe { NSColor::blueColor() });
       let r = (srgb.redComponent() * 255.0) as u8;
       let g = (srgb.greenComponent() * 255.0) as u8;
       let b = (srgb.blueComponent() * 255.0) as u8;
       let a = (srgb.alphaComponent() * 255.0) as u8;
       AccentColor { rgba: [r, g, b, a], name: None }
   }

   fn read_contrast() -> Contrast {
       let workspace = unsafe { NSWorkspace::sharedWorkspace() };
       if unsafe { workspace.accessibilityDisplayShouldIncreaseContrast() } {
           Contrast::Increased
       } else { Contrast::Standard }
   }

   fn read_reduced_motion() -> bool {
       let workspace = unsafe { NSWorkspace::sharedWorkspace() };
       unsafe { workspace.accessibilityDisplayShouldReduceMotion() }
   }
   ```

3. **Windows reader**
   `src/platform/windows.rs`:
   ```rust
   use windows::UI::ViewManagement::{UISettings, UIColorType};
   use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION, SPI_GETHIGHCONTRAST, HIGHCONTRASTW, HCF_HIGHCONTRASTON};

   pub fn theme_snapshot() -> ThemeSnapshot {
       let settings = UISettings::new().expect("UISettings");
       let bg = settings.GetColorValue(UIColorType::Background).unwrap_or_default();
       let scheme = if luminance(bg.R, bg.G, bg.B) < 0.5 { ColorScheme::Dark } else { ColorScheme::Light };

       let accent_color = settings.GetColorValue(UIColorType::Accent).unwrap_or_default();
       let accent = AccentColor {
           rgba: [accent_color.R, accent_color.G, accent_color.B, accent_color.A],
           name: None,
       };

       let contrast = read_contrast();
       let reduced_motion = read_reduced_motion();

       ThemeSnapshot { scheme, accent, contrast, reduced_motion }
   }

   fn luminance(r: u8, g: u8, b: u8) -> f32 {
       (0.299 * r as f32 + 0.587 * g as f32 + 0.114 * b as f32) / 255.0
   }

   fn read_contrast() -> Contrast {
       let mut hc = HIGHCONTRASTW { cbSize: size_of::<HIGHCONTRASTW>() as u32, ..Default::default() };
       unsafe {
           let _ = SystemParametersInfoW(
               SPI_GETHIGHCONTRAST, hc.cbSize,
               Some(&mut hc as *mut _ as *mut _),
               Default::default(),
           );
       }
       if hc.dwFlags.contains(HCF_HIGHCONTRASTON) { Contrast::Increased } else { Contrast::Standard }
   }

   fn read_reduced_motion() -> bool {
       let mut animation: BOOL = false.into();
       unsafe {
           let _ = SystemParametersInfoW(
               SPI_GETCLIENTAREAANIMATION, 0,
               Some(&mut animation as *mut _ as *mut _),
               Default::default(),
           );
       }
       !animation.as_bool() // returns true if reduced motion is on (animations off)
   }
   ```

4. **Linux reader (best-effort scaffolding)**
   Per [05-platform-linux.md § MVP scope](../design/05-platform-linux.md#mvp-scope-on-linux), this returns sensible defaults via `ashpd`. Full subscription is in task 06; this task is just the snapshot.

   ```rust
   pub fn theme_snapshot() -> ThemeSnapshot {
       futures::executor::block_on(async {
           let settings = ashpd::desktop::settings::Settings::new().await;
           // ... read color-scheme (0/1/2), accent-color (f64,f64,f64), contrast (0/1)
           // Return defaults on Err.
           default_snapshot()
       })
   }
   ```

5. **Tauri command**
   `src/commands.rs`:
   ```rust
   #[tauri::command]
   pub async fn theme_get<R: Runtime>(_app: AppHandle<R>) -> Result<ThemeSnapshot> {
       Ok(platform::theme_snapshot())
   }
   ```

6. **Permissions**
   - `permissions/autogenerated/commands/theme-get.toml` (auto).
   - `permissions/default.toml`: add `allow-theme-get`.

7. **Tests**
   - macOS / Windows: smoke test that `theme_snapshot()` returns valid RGBA (not all zeros) and `scheme` is one of Light/Dark.
   - Linux: tolerant test — accepts default if portal unavailable.

## Acceptance criteria

- [ ] `cargo test --workspace` passes on all three OSes.
- [ ] On macOS in dark mode, `theme_snapshot().scheme == ColorScheme::Dark`.
- [ ] On Windows with high contrast on (Win + Ctrl + C), `contrast == Contrast::Increased`.
- [ ] On Windows with "Show animations" off, `reduced_motion == true`.
- [ ] `accent.rgba` is non-zero on macOS and Windows in default settings.
- [ ] `permissions/default.toml` lists `allow-theme-get`.
- [ ] All AppKit calls go through the main-thread helper.

## Out of scope

- Subscription / events — [task 06](./06-signal-subscriptions.md).
- Bootstrap-time injection of `data-color-scheme` — [task 06](./06-signal-subscriptions.md).

## Notes

- The `with_main_thread` helper in `src/lib.rs` (or a `util.rs`) wraps `app.run_on_main_thread` with a oneshot channel for sync reads. Define it once and reuse across tasks.
- `NSColor::controlAccentColor()` requires macOS 10.14+. We're on 13+ minimum so this is fine.
- Windows `UISettings` is a WinRT type; needs `UI_ViewManagement` feature in `windows` crate. Already added in [task 03](./03-rust-plugin-scaffold.md).
- On Linux without portal support (no GNOME, no Adwaita-aware DE), the default snapshot is `{ scheme: Light, accent: rgba=[53,132,228,255] (Adwaita blue), contrast: Standard, reduced_motion: false }`.
