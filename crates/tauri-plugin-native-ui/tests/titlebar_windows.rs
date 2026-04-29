// SPDX-License-Identifier: MIT OR Apache-2.0

//! Integration tests for `chrome_apply_titlebar` on Windows.
//!
//! Real-HWND tests are `#[ignore]`d by default because they require:
//!
//! 1. A Tauri Windows test harness that can drive a `WebviewWindow` round-trip
//!    (the `tauri-runtime-wry` mock harness doesn't currently surface an HWND
//!    in unit tests).
//! 2. A live DWM, which is gated to GUI-session runs.
//!
//! The serde / sanity checks below run unconditionally so the IPC contract
//! drift (TitleBarOptions camelCase, lowercased style enum) is caught on every
//! PR even when the matrix doesn't include a Windows GUI runner.
//!
//! Run the ignored tests locally with:
//! `cargo test -p tauri-plugin-native-ui --test titlebar_windows -- --ignored`.

#![cfg(target_os = "windows")]

use tauri_plugin_native_ui::{TitleBarOptions, TitleBarStyle};

#[test]
fn options_round_trip_through_serde() {
    // Sanity-check the IPC shape: camelCase, lowercased style enum, optional
    // inset / label / transparent. Catches accidental rename_all drift between
    // the Rust models and the TS mirror in `packages/tauri-bindings`.
    let opts = TitleBarOptions {
        style: TitleBarStyle::Native,
        inset: None,
        label: Some("main".into()),
        transparent: Some(false),
    };
    let json = serde_json::to_string(&opts).expect("serialize");
    assert!(json.contains("\"style\":\"native\""), "json={json}");
    assert!(json.contains("\"label\":\"main\""), "json={json}");
    assert!(json.contains("\"transparent\":false"), "json={json}");
}

#[test]
#[ignore = "requires a Windows GUI session + Tauri test harness — see module docs"]
fn native_titlebar_sets_immersive_dark_mode() {
    // Sketch of the test, to be filled in when the Windows Tauri test harness
    // is wired up:
    //
    // 1. Build a Tauri test app with one webview window.
    // 2. Call `chrome_apply_titlebar({ style: 'native', label: None })` while
    //    the OS theme is dark.
    // 3. Read back the attribute via:
    //
    //        use windows::Win32::Graphics::Dwm::{
    //            DwmGetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE,
    //        };
    //        let mut value: i32 = 0;
    //        unsafe {
    //            DwmGetWindowAttribute(
    //                hwnd,
    //                DWMWA_USE_IMMERSIVE_DARK_MODE,
    //                &mut value as *mut _ as *mut _,
    //                std::mem::size_of::<i32>() as u32,
    //            ).unwrap();
    //        }
    //        assert_eq!(value, 1);
    //
    // 4. Repeat with the OS theme switched to light and assert `0`.
    let _opts = TitleBarOptions {
        style: TitleBarStyle::Native,
        inset: None,
        label: None,
        transparent: None,
    };
}

#[test]
#[ignore = "requires a Windows GUI session + Tauri test harness — see module docs"]
fn overlay_titlebar_is_noop_pending_task_14() {
    // Until task 14 lands the WM_NCCALCSIZE / WM_NCHITTEST subclass, applying
    // overlay/transparent on Windows must be a no-op (rather than a half-applied
    // state with no caption-button hit-testing). This test asserts the HWND
    // style bits are unchanged after the call. Acceptance criterion in
    // docs/tasks/10-titlebar-windows.md:
    //
    //   `style: 'overlay'` or `'transparent'` on Windows emits `tracing::info!`
    //   warning that task 14 is required, but still returns `Ok`.
    let _opts = TitleBarOptions {
        style: TitleBarStyle::Overlay,
        inset: None,
        label: None,
        transparent: None,
    };
}
