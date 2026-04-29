// SPDX-License-Identifier: MIT OR Apache-2.0

//! Per-OS platform modules. Each is gated to its target so the cross-OS
//! `cargo check` matrix never tries to compile foreign-platform code.
//!
//! See:
//! - `docs/design/03-platform-macos.md`
//! - `docs/design/04-platform-windows.md`
//! - `docs/design/05-platform-linux.md`

#[cfg(target_os = "macos")]
pub mod macos;

#[cfg(target_os = "macos")]
pub(crate) mod macos_delegate;

#[cfg(target_os = "windows")]
pub mod windows;

#[cfg(target_os = "windows")]
pub mod windows_subclass;

#[cfg(target_os = "linux")]
pub mod linux;

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub(crate) mod subscription;

/// Cross-platform `platform_info` dispatcher. Forwards to the per-OS module.
///
/// One of the three `cfg`-gated branches is always taken on a supported
/// target; the trailing `unreachable!()` is unreachable in practice but
/// silences "type annotations needed" in the empty cross-OS-`cargo-check`
/// fallback configuration.
pub fn platform_info() -> crate::models::PlatformInfo {
    #[cfg(target_os = "macos")]
    {
        return macos::platform_info();
    }
    #[cfg(target_os = "windows")]
    {
        return windows::platform_info();
    }
    #[cfg(target_os = "linux")]
    {
        return linux::platform_info();
    }
    #[allow(unreachable_code)]
    {
        unreachable!("unsupported target OS")
    }
}

/// Cross-platform `theme_snapshot` dispatcher.
///
/// On macOS the per-OS reader requires the AppKit main thread; off-thread
/// callers (e.g. integration tests) get a sensible default. The `theme_get`
/// command in `crate::commands` performs the main-thread hop before
/// invoking this so the IPC path reads real values.
pub fn theme_snapshot() -> crate::models::ThemeSnapshot {
    #[cfg(target_os = "macos")]
    {
        return macos::theme_snapshot();
    }
    #[cfg(target_os = "windows")]
    {
        return windows::theme_snapshot();
    }
    #[cfg(target_os = "linux")]
    {
        return linux::theme_snapshot();
    }
    #[allow(unreachable_code)]
    {
        unreachable!("unsupported target OS")
    }
}

/// Cross-platform `subscribe` dispatcher.
///
/// Forwards to the per-OS module which installs long-lived observers /
/// streams that re-emit `native-ui://*` events whenever the system's theme,
/// accent, contrast, or reduced-motion preferences change. Subscriptions
/// are app-lifetime — there is no public unsubscribe in the MVP. See
/// `docs/tasks/06-signal-subscriptions.md`.
pub(crate) fn subscribe<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
) -> std::result::Result<(), Box<dyn std::error::Error>> {
    #[cfg(target_os = "macos")]
    {
        macos::subscribe(app)?;
    }
    #[cfg(target_os = "windows")]
    {
        windows::subscribe(app)?;
    }
    #[cfg(target_os = "linux")]
    {
        linux::subscribe(app)?;
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = app;
    }
    Ok(())
}

/// Cross-platform `apply_titlebar` dispatcher.
///
/// macOS does the real work (style mask, traffic-light inset, transparency);
/// Windows applies `DWMWA_USE_IMMERSIVE_DARK_MODE` + `DWMWA_BORDER_COLOR` and
/// kicks `SWP_FRAMECHANGED` for the `Native` style — `Overlay` /
/// `Transparent` are deferred to [task 14](../../docs/tasks/14-windows-snap-layouts.md);
/// Linux echoes back a faithful `TitleBarApplied` (with a `tracing::warn!` for
/// non-MVP custom-chrome scope).
///
/// `scheme` is the current OS color scheme — Windows reads it for the
/// immersive-dark-mode flag; macOS / Linux ignore it.
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub(crate) fn apply_titlebar<R: tauri::Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &crate::models::TitleBarOptions,
    scheme: crate::models::ColorScheme,
) -> crate::Result<crate::models::TitleBarApplied> {
    #[cfg(target_os = "macos")]
    {
        return macos::apply_titlebar(window, opts, scheme);
    }
    #[cfg(target_os = "windows")]
    {
        return windows::apply_titlebar(window, opts, scheme);
    }
    #[cfg(target_os = "linux")]
    {
        return linux::apply_titlebar(window, opts, scheme);
    }
    #[allow(unreachable_code)]
    {
        let _ = (window, opts, scheme);
        unreachable!("unsupported target OS")
    }
}

/// Re-apply the titlebar's theme-dependent attributes to every known window
/// after a system theme change.
///
/// On Windows this re-runs `DwmSetWindowAttribute(DWMWA_USE_IMMERSIVE_DARK_MODE,
/// …)` so the OS-drawn caption follows light/dark toggles. macOS picks this
/// up automatically via `NSAppearance` propagation; Linux defers titlebar
/// theming to the WM. Errors are logged at `tracing::warn!` and swallowed —
/// the theme event has already fired and we don't want to tear down the
/// subscriber for a transient per-window failure.
///
/// Currently only invoked from `windows::subscribe` (via the per-OS module's
/// internal helper); the cross-platform dispatcher exists for symmetry with
/// the rest of the platform surface and so future per-OS additions (e.g. a
/// KDE Plasma color-scheme follower) can wire through one named entry point.
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
#[allow(dead_code)]
pub(crate) fn reapply_titlebar_theme<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    scheme: crate::models::ColorScheme,
) {
    #[cfg(target_os = "macos")]
    {
        let _ = (app, scheme);
    }
    #[cfg(target_os = "windows")]
    {
        windows::reapply_titlebar_theme(app, scheme);
    }
    #[cfg(target_os = "linux")]
    {
        let _ = (app, scheme);
    }
}

/// Cross-platform `apply_backdrop` dispatcher.
///
/// macOS / Windows do the real `window-vibrancy` work; Linux is a hard
/// no-op (returns `AppliedKind::Noop` regardless of input). `safe_mode`
/// short-circuits the macOS path to `AppliedKind::CssFallback` without
/// touching AppKit — see
/// `docs/design/03-platform-macos.md#app-store-eligibility-and-safe-mode`.
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub(crate) fn apply_backdrop<R: tauri::Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &crate::models::BackdropOptions,
    safe_mode: bool,
) -> crate::Result<crate::models::BackdropApplied> {
    #[cfg(target_os = "macos")]
    {
        return macos::apply_backdrop(window, opts, safe_mode);
    }
    #[cfg(target_os = "windows")]
    {
        return windows::apply_backdrop(window, opts, safe_mode);
    }
    #[cfg(target_os = "linux")]
    {
        return linux::apply_backdrop(window, opts, safe_mode);
    }
    #[allow(unreachable_code)]
    {
        let _ = (window, opts, safe_mode);
        unreachable!("unsupported target OS")
    }
}

/// Cross-platform `set_caption_button_rects` dispatcher.
///
/// Windows looks up the per-HWND `SubclassState` in
/// [`windows_subclass::SubclassRegistry`] and updates the cached rects so
/// the next `WM_NCHITTEST` returns the correct caption-button code.
/// macOS / Linux are no-ops — caption buttons there are either system-drawn
/// (macOS traffic lights) or absent (Linux Adwaita-CSD), so JS-side rects
/// are not needed for OS hit-testing.
///
/// `rects` are in **physical pixels** (JS multiplies by `devicePixelRatio`
/// before invoking). See `docs/tasks/14-windows-snap-layouts.md` step 10.
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub(crate) fn set_caption_button_rects<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    window: &tauri::WebviewWindow<R>,
    rects: &crate::models::CaptionButtonRects,
) -> crate::Result<()> {
    #[cfg(target_os = "windows")]
    {
        windows_subclass::set_caption_button_rects(app, window, rects)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, window, rects);
        Ok(())
    }
}

/// Cross-platform `menu_apply_declarative` dispatcher.
///
/// Returns `Ok(true)` when the per-OS module fully consumed the schema
/// (currently Linux + dbusmenu when the global-menu host is live). The
/// caller then skips the in-process `tauri::menu` reconciler — the menu is
/// already on the DE's global bar. Returns `Ok(false)` to mean "fall
/// through to the standard reconciler" (macOS / Windows / Linux without a
/// Registrar). Errors propagate as platform errors — note that
/// `PluginError::Unsupported` from the Linux path is *not* an error here
/// either, it's a soft signal to fall back; the dispatcher converts it.
///
/// Async because the Linux dbusmenu path is async (zbus session-bus
/// connect + Registrar IPC). On macOS / Windows it resolves immediately.
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub(crate) async fn menu_apply_declarative<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    schema: &crate::models::MenuSchema,
) -> crate::Result<bool> {
    #[cfg(target_os = "linux")]
    {
        if linux::global_menu_available() {
            match linux::menu_apply_dbusmenu(app, schema).await {
                Ok(()) => return Ok(true),
                // Soft-unsupported (Wayland-native KDE, missing X handle):
                // fall through to the in-process reconciler so the HTML
                // `<MenuBar>` can render. The platform module already
                // logged the reason at `tracing::warn!`.
                Err(crate::PluginError::Unsupported(_)) => return Ok(false),
                Err(other) => return Err(other),
            }
        }
        return Ok(false);
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app, schema);
        Ok(false)
    }
}

/// Cross-platform default snapshot — Adwaita blue accent, light scheme,
/// standard contrast, motion enabled. Used as the off-main-thread fallback on
/// macOS and as the portal-unavailable fallback on Linux. See
/// `docs/design/05-platform-linux.md#theme--accent--contrast-detection-via-ashpd`
/// for the source of the Adwaita blue (`#3584e4`) constant.
pub(crate) fn default_snapshot() -> crate::models::ThemeSnapshot {
    use crate::models::{AccentColor, ColorScheme, Contrast, ThemeSnapshot};
    ThemeSnapshot {
        scheme: ColorScheme::Light,
        accent: AccentColor {
            rgba: [53, 132, 228, 255],
            name: None,
        },
        contrast: Contrast::Standard,
        reduced_motion: false,
    }
}
