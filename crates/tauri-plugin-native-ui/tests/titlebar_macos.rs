// SPDX-License-Identifier: MIT OR Apache-2.0

//! Integration tests for `chrome_apply_titlebar` on macOS.
//!
//! These exercise the real AppKit path — `setStyleMask`, `setTitleVisibility`,
//! traffic-light origin re-positioning. They are `#[ignore]`d by default
//! because they require:
//!
//! 1. Running on the AppKit main thread (Tauri's IPC tests run off-main; we'd
//!    need a full `tauri::test::mock_app` harness here, which lands with
//!    later chrome work).
//! 2. A real `WebviewWindow` — `tauri-runtime-wry`'s test harness does not
//!    currently support driving NSWindow round-trips from a unit test.
//!
//! Run locally with: `cargo test -p tauri-plugin-native-ui --test titlebar_macos -- --ignored`.

#![cfg(target_os = "macos")]

use tauri_plugin_native_ui::{TitleBarOptions, TitleBarStyle, TrafficLightInset};

#[test]
#[ignore = "requires a full macOS Tauri test harness — see module docs"]
fn overlay_titlebar_repositions_traffic_lights() {
    // Sketch of the test, to be filled in when the macOS Tauri test harness
    // is wired up alongside task 12.
    //
    // 1. Build a Tauri test app with one webview window.
    // 2. Call `chrome_apply_titlebar` with:
    //        TitleBarOptions {
    //            style: TitleBarStyle::Overlay,
    //            inset: Some(TrafficLightInset { x: 19.0, y: 24.0 }),
    //            label: None,
    //            transparent: None,
    //        }
    // 3. Read back `[NSWindow standardWindowButton:NSWindowCloseButton].frame`
    //    via the AppKit main thread and assert origin ≈ (19, 24).
    let _opts = TitleBarOptions {
        style: TitleBarStyle::Overlay,
        inset: Some(TrafficLightInset { x: 19.0, y: 24.0 }),
        label: None,
        transparent: None,
    };
}

#[test]
fn options_round_trip_through_serde() {
    // Sanity-check the IPC shape: camelCase, lowercased style enum, optional
    // inset / label / transparent. Catches accidental rename_all drift
    // between the Rust models and the TS mirror.
    let opts = TitleBarOptions {
        style: TitleBarStyle::Overlay,
        inset: Some(TrafficLightInset { x: 19.0, y: 24.0 }),
        label: Some("main".into()),
        transparent: Some(true),
    };
    let json = serde_json::to_string(&opts).expect("serialize");
    assert!(json.contains("\"style\":\"overlay\""), "json={json}");
    assert!(json.contains("\"inset\":{\"x\":19.0,\"y\":24.0}"), "json={json}");
    assert!(json.contains("\"label\":\"main\""), "json={json}");
    assert!(json.contains("\"transparent\":true"), "json={json}");
}
