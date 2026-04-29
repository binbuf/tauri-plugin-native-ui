// SPDX-License-Identifier: MIT OR Apache-2.0

//! Smoke tests for `platform_info`.
//!
//! These run on whatever host CI is on; we assert the *invariants* (OS is one
//! of three, version is non-empty, capability flags fit the OS) rather than
//! pin specific version strings (which drift across CI image upgrades).

use tauri_plugin_native_ui::OperatingSystem;

#[test]
fn platform_info_returns_known_os() {
    let info = tauri_plugin_native_ui::platform::platform_info();
    assert!(
        matches!(
            info.os,
            OperatingSystem::Macos | OperatingSystem::Windows | OperatingSystem::Linux
        ),
        "unexpected OS variant: {:?}",
        info.os,
    );
    assert!(!info.version.is_empty(), "version must be populated");
}

#[cfg(target_os = "macos")]
#[test]
fn macos_capability_flags_are_consistent() {
    let info = tauri_plugin_native_ui::platform::platform_info();
    assert!(matches!(info.os, OperatingSystem::Macos));
    // macOS-only flags: vibrancy/liquid-glass possible, mica/acrylic never.
    assert!(!info.supports_mica);
    assert!(!info.supports_acrylic);
    // No Linux fields on macOS.
    assert!(info.de.is_none());
    assert!(info.global_menu_available.is_none());
}

#[cfg(target_os = "windows")]
#[test]
fn windows_capability_flags_are_consistent() {
    let info = tauri_plugin_native_ui::platform::platform_info();
    assert!(matches!(info.os, OperatingSystem::Windows));
    // Windows-only flags: mica/acrylic possible, vibrancy/liquid-glass never.
    assert!(!info.supports_vibrancy);
    assert!(!info.supports_liquid_glass);
    // No Linux fields on Windows.
    assert!(info.de.is_none());
    assert!(info.global_menu_available.is_none());
    // Version always carries the build-number tail "(NNNNN)".
    assert!(
        info.version.contains('('),
        "windows version should include build number: {}",
        info.version,
    );
}

#[cfg(target_os = "linux")]
#[test]
fn linux_capability_flags_are_consistent() {
    let info = tauri_plugin_native_ui::platform::platform_info();
    assert!(matches!(info.os, OperatingSystem::Linux));
    // Translucency is uniformly unsupported on Linux — see
    // docs/design/05-platform-linux.md#translucency-skip-linux.
    assert!(!info.supports_mica);
    assert!(!info.supports_acrylic);
    assert!(!info.supports_vibrancy);
    assert!(!info.supports_liquid_glass);
    // DE detection always returns Some(_); global-menu probe always returns
    // Some(true|false) (timeout / error → Some(false)).
    assert!(info.de.is_some());
    assert!(info.global_menu_available.is_some());
}
