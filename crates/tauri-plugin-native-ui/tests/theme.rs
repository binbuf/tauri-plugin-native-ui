// SPDX-License-Identifier: MIT OR Apache-2.0

//! Smoke tests for `theme_snapshot`.
//!
//! Tests assert *invariants* (variant set, RGBA shape) rather than concrete
//! values, since the host CI image's theme/accent/contrast preferences drift.
//!
//! Note on macOS: integration tests do **not** run on the AppKit main
//! thread, so `MainThreadMarker::new()` returns `None` and
//! `theme_snapshot()` falls back to the cross-platform default snapshot.
//! That fallback still produces a valid, non-zero RGBA — the invariants
//! below hold either way. The `theme_get` IPC command exercises the real
//! AppKit path via `crate::with_main_thread`; testing that requires a full
//! Tauri test harness which is out of scope for this task.

use tauri_plugin_native_ui::{ColorScheme, Contrast};

#[test]
fn theme_snapshot_produces_valid_shape() {
    let snapshot = tauri_plugin_native_ui::platform::theme_snapshot();

    assert!(matches!(
        snapshot.scheme,
        ColorScheme::Light | ColorScheme::Dark
    ));
    assert!(matches!(
        snapshot.contrast,
        Contrast::Standard | Contrast::Increased
    ));

    // Accent must be a populated, non-all-zero RGBA. The Adwaita-blue
    // default `[53, 132, 228, 255]` satisfies this, as do any real system
    // accents on macOS / Windows.
    let [r, g, b, a] = snapshot.accent.rgba;
    assert!(
        r != 0 || g != 0 || b != 0,
        "accent rgb must not be entirely zero: {:?}",
        snapshot.accent.rgba
    );
    assert!(a > 0, "accent alpha must be non-zero (got {a})");
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
#[test]
fn theme_snapshot_accent_alpha_is_opaque() {
    // System accent colors on macOS / Windows are always fully opaque; the
    // alpha channel of the default fallback is also 255. We pin this so a
    // future regression that drops alpha to zero is caught.
    let snapshot = tauri_plugin_native_ui::platform::theme_snapshot();
    assert_eq!(
        snapshot.accent.rgba[3], 255,
        "accent alpha should be fully opaque on macOS/Windows"
    );
}

#[cfg(target_os = "linux")]
#[test]
fn theme_snapshot_tolerates_missing_portal() {
    // On Linux runners without a session DBus / appearance portal, the call
    // should *not* panic — it returns the Adwaita-blue default. This is the
    // explicit MVP-scope contract per docs/design/05-platform-linux.md.
    let snapshot = tauri_plugin_native_ui::platform::theme_snapshot();
    let [r, g, b, _a] = snapshot.accent.rgba;
    // Defaults or real values — either way the rgb tuple is non-zero.
    assert!(r != 0 || g != 0 || b != 0);
}
