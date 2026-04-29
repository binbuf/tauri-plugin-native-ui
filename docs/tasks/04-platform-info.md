---
status: complete
phase: rust-plugin
depends-on: ["03"]
implements:
  - ../design/02-rust-plugin.md
  - ../design/03-platform-macos.md
  - ../design/04-platform-windows.md
  - ../design/05-platform-linux.md
---

# 04 — Platform info command

## Goal

Implement the first command: `platform_info`. After this task the plugin can answer "what OS am I on, what version, what desktop environment, can I do Mica/vibrancy/Liquid Glass" — used by `bootstrap()` and many downstream branches.

## Steps

1. **Model**
   `src/models.rs`:
   ```rust
   use serde::{Deserialize, Serialize};

   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct PlatformInfo {
       pub os: OperatingSystem,
       pub version: String,            // human-readable, e.g., "14.5.0", "11.0 (22631)", "GNOME 47"
       pub de: Option<DesktopEnvironment>, // Linux only
       pub global_menu_available: Option<bool>, // Linux only; None on macOS/Windows
       pub is_app_store_build: bool,
       pub supports_mica: bool,
       pub supports_acrylic: bool,
       pub supports_liquid_glass: bool,
       pub supports_vibrancy: bool,
       pub has_native_decorations: bool, // reads tauri.conf.json's window decorations setting
   }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
   #[serde(rename_all = "lowercase")]
   pub enum OperatingSystem { Macos, Windows, Linux }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
   #[serde(rename_all = "kebab-case")]
   pub enum DesktopEnvironment {
       Gnome, Pantheon, Cinnamon, Budgie, Mate, Xfce, KdePlasma,
       Hyprland, Sway, Other,
   }
   ```

2. **Per-platform detection**

   `src/platform/macos.rs`:
   ```rust
   use crate::models::{PlatformInfo, OperatingSystem};

   pub fn platform_info() -> PlatformInfo {
       let version = sw_vers_product_version(); // wraps `sw_vers -productVersion`, or NSProcessInfo
       let major: u32 = version.split('.').next().and_then(|s| s.parse().ok()).unwrap_or(0);
       PlatformInfo {
           os: OperatingSystem::Macos,
           version,
           de: None,
           is_app_store_build: detect_app_store_build(),
           supports_mica: false,
           supports_acrylic: false,
           supports_liquid_glass: major >= 26,
           supports_vibrancy: cfg!(feature = "macos-private-api"),
           has_native_decorations: true, // overridden by caller using window state
       }
   }

   fn sw_vers_product_version() -> String {
       use objc2::ClassType;
       use objc2_foundation::NSProcessInfo;
       let mtm = unsafe { objc2_foundation::MainThreadMarker::new_unchecked() };
       let info = NSProcessInfo::processInfo();
       let v = info.operatingSystemVersion();
       format!("{}.{}.{}", v.majorVersion, v.minorVersion, v.patchVersion)
   }

   fn detect_app_store_build() -> bool {
       // Heuristic: Mac App Store apps have `_MASReceipt/receipt` in the bundle.
       // Read NSBundle.mainBundle.appStoreReceiptURL and check existence.
       false // placeholder; refine in a follow-up
   }
   ```

   `src/platform/windows.rs`:
   ```rust
   use crate::models::{PlatformInfo, OperatingSystem};
   use windows::Win32::System::SystemInformation::{OSVERSIONINFOEXW, GetVersionExW};
   use windows::Wdk::System::SystemServices::RtlGetVersion;

   pub fn platform_info() -> PlatformInfo {
       let v = rtl_get_version();
       let build = v.dwBuildNumber;
       PlatformInfo {
           os: OperatingSystem::Windows,
           version: format!("{}.{}.{} ({})", v.dwMajorVersion, v.dwMinorVersion, v.dwBuildNumber, build),
           de: None,
           is_app_store_build: false, // could read AppXPackageId; out of MVP
           supports_mica: build >= 22000,                     // Win 11 21H2+
           supports_acrylic: build >= 17763,                  // Win 10 1809+
           supports_liquid_glass: false,
           supports_vibrancy: false,
           has_native_decorations: true,
       }
   }
   ```

   `src/platform/linux.rs` — full DE detection per [05-platform-linux.md § DE detection](../design/05-platform-linux.md#de-detection); `global_menu_available()` per [05-platform-linux.md § Menu bar](../design/05-platform-linux.md#menu-bar):
   ```rust
   use crate::models::{PlatformInfo, OperatingSystem, DesktopEnvironment};

   pub fn platform_info() -> PlatformInfo {
       let de = detect_de();
       PlatformInfo {
           os: OperatingSystem::Linux,
           version: lsb_release(),
           de: Some(de),
           global_menu_available: Some(global_menu_available()), // cached OnceLock; probed at init
           is_app_store_build: false,
           supports_mica: false,
           supports_acrylic: false,
           supports_liquid_glass: false,
           supports_vibrancy: false,
           has_native_decorations: true,
       }
   }

   fn detect_de() -> DesktopEnvironment { /* per design doc */ }
   fn lsb_release() -> String { /* try /etc/os-release; fallback "linux" */ }
   ```

3. **Tauri command**
   `src/commands.rs`:
   ```rust
   use crate::{models::PlatformInfo, platform, Result};
   use tauri::{AppHandle, Runtime};

   #[tauri::command]
   pub async fn platform_info<R: Runtime>(_app: AppHandle<R>) -> Result<PlatformInfo> {
       Ok(platform::platform_info())
   }
   ```

   And from `src/platform/mod.rs`:
   ```rust
   pub fn platform_info() -> crate::models::PlatformInfo {
       #[cfg(target_os = "macos")]   { return macos::platform_info(); }
       #[cfg(target_os = "windows")] { return windows::platform_info(); }
       #[cfg(target_os = "linux")]   { return linux::platform_info(); }
       #[allow(unreachable_code)]    { unreachable!() }
   }
   ```

4. **Wire in `lib.rs`**
   Add `commands::platform_info` to `tauri::generate_handler![ ... ]`.

5. **Permissions**
   - `permissions/autogenerated/commands/platform-info.toml` (auto-generated by `build.rs` from `tauri_plugin::Builder::new(&["platform_info"]).build()`).
   - `permissions/default.toml` adds `permissions = ["allow-platform-info"]`.

6. **Rust tests**
   `crates/tauri-plugin-native-ui/tests/platform_info.rs`:
   ```rust
   #[test]
   fn platform_info_returns_known_os() {
       let info = tauri_plugin_native_ui::platform::platform_info();
       assert!(matches!(
           info.os,
           tauri_plugin_native_ui::OperatingSystem::Macos
             | tauri_plugin_native_ui::OperatingSystem::Windows
             | tauri_plugin_native_ui::OperatingSystem::Linux
       ));
       assert!(!info.version.is_empty());
   }
   ```

## Acceptance criteria

- [ ] `cargo test --workspace` passes (the platform_info smoke test).
- [ ] `cargo clippy --workspace -- -D warnings` passes on all three OSes.
- [ ] On macOS, `version` matches `sw_vers -productVersion` output.
- [ ] On Windows, `version` includes the build number (matches `[System.Environment]::OSVersion.Version`).
- [ ] On Linux, `de` is set correctly for `XDG_CURRENT_DESKTOP=GNOME:ubuntu` (returns `Gnome`).
- [ ] On Linux, `globalMenuAvailable` is `Some(false)` when `com.canonical.AppMenu.Registrar` is absent; `Some(true)` when present.
- [ ] On macOS and Windows, `globalMenuAvailable` is `None`.
- [ ] `supports_liquid_glass` is `true` only on macOS 26+.
- [ ] `supports_mica` is `true` only on Windows 11 (build ≥ 22000).
- [ ] `permissions/default.toml` includes `allow-platform-info`.
- [ ] No private-API calls in `platform_info` itself (Mac App Store-safe by default).

## Out of scope

- Theme detection (light/dark scheme) — [task 05](./05-theme-detection.md).
- Accent color, contrast, reduced-motion — [task 06](./06-signal-subscriptions.md).
- `is_app_store_build` deep heuristics — best-effort in MVP.
- WinRT package detection (`AppXPackageId`) — best-effort, defer.

## Notes

- `OSVERSIONINFOEXW` from `GetVersionExW` is *spoofed* by Windows after Win 8 (always returns 6.2 unless manifest says otherwise). Use `RtlGetVersion` from `windows::Wdk` — it returns truth.
- Per [03-platform-macos.md § Threading](../design/03-platform-macos.md#threading), the macOS `NSProcessInfo` call happens on the calling thread (it's thread-safe). No `run_on_main_thread` needed for this command.
- `has_native_decorations: true` is the default. The TS adapter's `bootstrap({ chrome: 'custom' })` reads this to assert the consumer's `tauri.conf.json` is correctly configured. See [06-chrome-modes.md § failure modes](../design/06-chrome-modes.md#failure-modes).
