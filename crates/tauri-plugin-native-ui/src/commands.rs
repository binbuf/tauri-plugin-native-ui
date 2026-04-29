// SPDX-License-Identifier: MIT OR Apache-2.0

//! `#[tauri::command]` surface for the plugin.
//!
//! Commands land incrementally:
//!
//! - task 04 — `platform_info` ✓
//! - task 05 — `theme_get` ✓
//! - task 06 — `theme_subscribe` ✓
//! - task 09/10 — `chrome_apply_titlebar`
//! - task 11 — `chrome_apply_backdrop`
//! - task 14 — `chrome_set_caption_button_rects`
//! - task 15 — `menu_apply_declarative`
//! - task 17 — `tray_apply_declarative`
//!
//! See `docs/design/02-rust-plugin.md#command-surface` for the full table.

use crate::{
    error::PluginError,
    menu,
    models::{
        BackdropApplied, BackdropOptions, CaptionButtonRects, CaptionButtonRectsPayload,
        MenuSchema, PlatformInfo, ThemeSnapshot, TitleBarApplied, TitleBarOptions, TraySchema,
    },
    platform, tray, PluginState, Result,
};
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Return a snapshot of the host OS, version, and capability flags. Cheap to
/// call (no IO on macOS / Windows; one cached DBus probe on Linux). Used by
/// the TS adapter's `bootstrap()` and many downstream conditional branches.
#[tauri::command]
pub async fn platform_info<R: Runtime>(_app: AppHandle<R>) -> Result<PlatformInfo> {
    Ok(platform::platform_info())
}

/// Synchronous read of the current OS theme: light/dark scheme, accent color,
/// contrast preference, reduced-motion preference.
///
/// On macOS this hops to the AppKit main thread (NSApplication, NSColor,
/// NSWorkspace are all main-thread-only). On Windows / Linux the underlying
/// reads are thread-safe. Subscription to changes lands in task 06; this
/// command is a one-shot snapshot.
///
/// See `docs/design/08-theming.md` and the per-OS docs (03/04/05).
#[tauri::command]
pub async fn theme_get<R: Runtime>(app: AppHandle<R>) -> Result<ThemeSnapshot> {
    #[cfg(target_os = "macos")]
    {
        // Run on the main thread; `theme_snapshot` itself just calls into
        // AppKit and trusts the marker, so the read is the same code path
        // that the test harness exercises off-main-thread (where it falls
        // back to defaults).
        crate::with_main_thread(&app, |_mtm| platform::theme_snapshot())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Ok(platform::theme_snapshot())
    }
}

/// Idempotent handshake: confirms the platform-level signal subscriptions
/// (theme / accent / contrast / reduced-motion) are running.
///
/// The actual observer wiring happens unconditionally in
/// [`crate::desktop::init`] when the plugin is set up — by the time this
/// command is reachable from JS, observers are already live. The TS adapter's
/// `bootstrap()` calls this so it has a stable `await` point before it
/// registers `native-ui://*` event listeners (avoids a race where listeners
/// attach before the OS subscribers are armed).
///
/// MVP subscriptions are app-lifetime — there is no per-window unsubscribe.
/// See [task 06](../../docs/tasks/06-signal-subscriptions.md) "Out of scope".
#[tauri::command]
pub async fn theme_subscribe<R: Runtime>(_app: AppHandle<R>) -> Result<()> {
    Ok(())
}

/// Apply a title-bar configuration to the named (or default `"main"`) window.
///
/// Performs the AppKit work on the macOS main thread; on Windows applies
/// `DWMWA_USE_IMMERSIVE_DARK_MODE` (driven by the current scheme) plus a
/// `SWP_FRAMECHANGED` repaint for `style: 'native'` — the custom-chrome
/// branch is deferred to
/// [task 14](../../../docs/tasks/14-windows-snap-layouts.md) and currently
/// no-ops with a `tracing::info!`. On Linux this is best-effort echo until
/// v1.1. Emits `native-ui://chrome-changed` with the applied state so
/// subscribers can reconcile UI without a re-fetch.
///
/// The current theme snapshot is read here (off the AppKit main thread on
/// macOS — see the `theme_get` doc-comment for why that's safe for the
/// `_scheme`-only consumer on macOS / Linux) and passed through to the
/// platform module so Windows can set the immersive-dark-mode flag without
/// re-querying.
///
/// See `docs/design/03-platform-macos.md`,
/// `docs/design/04-platform-windows.md`, and
/// `docs/design/06-chrome-modes.md`.
#[tauri::command]
pub async fn chrome_apply_titlebar<R: Runtime>(
    app: AppHandle<R>,
    opts: TitleBarOptions,
) -> Result<TitleBarApplied> {
    let label = opts.label.clone().unwrap_or_else(|| "main".into());
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| PluginError::WindowNotFound(label))?;
    let scheme = platform::theme_snapshot().scheme;
    let applied = platform::apply_titlebar(&window, &opts, scheme)?;
    app.emit("native-ui://chrome-changed", &applied)?;
    Ok(applied)
}

/// Apply a backdrop (vibrancy / Mica / Acrylic / Tabbed / Liquid-Glass) to the
/// named (or default `"main"`) window.
///
/// Routing — see `docs/design/06-chrome-modes.md#what-chromeapplybackdrop-does-in-each-mode`:
/// - macOS: real `NSVisualEffectView` via `window-vibrancy` when safe-mode is
///   off and the `macos-private-api` feature is on; otherwise CSS fallback.
/// - Windows: `apply_mica` / `apply_acrylic` / `apply_tabbed` from
///   `window-vibrancy`. Returns `applied: 'css-fallback'` on Win 10 for
///   Mica / Tabbed (capability-gated by `PlatformInfo::supports_mica`).
/// - Linux: always returns `applied: 'noop'` (KDE blur is a v1.x consideration
///   per `docs/design/05-platform-linux.md#translucency-skip-linux`).
///
/// `safe_mode` is read out of [`PluginState`] (see `Builder::safe_mode`) so
/// the consumer can opt out of private-API code paths at plugin-construction
/// time without having to gate every call on the JS side.
///
/// Emits `native-ui://chrome-changed` with the [`BackdropApplied`] payload so
/// subscribers can reconcile UI without a re-fetch.
#[tauri::command]
pub async fn chrome_apply_backdrop<R: Runtime>(
    app: AppHandle<R>,
    state: tauri::State<'_, PluginState>,
    opts: BackdropOptions,
) -> Result<BackdropApplied> {
    let label = opts.label.clone().unwrap_or_else(|| "main".into());
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| PluginError::WindowNotFound(label))?;
    let applied = platform::apply_backdrop(&window, &opts, state.safe_mode)?;
    app.emit("native-ui://chrome-changed", &applied)?;
    Ok(applied)
}

/// Cache the consumer-rendered caption-button rects (in physical pixels) on
/// the named (or default `"main"`) window. Used by the Win 11 Snap-Layouts
/// HWND subclass to answer `WM_NCHITTEST` over the maximize button — which
/// is the OS hook that triggers the Snap-Layouts flyout.
///
/// The JS adapter calls this on every layout change, resize, and DPI change
/// (see `docs/tasks/14-windows-snap-layouts.md` step 10). On macOS / Linux
/// it is a no-op success — caption buttons there are either system-drawn
/// (macOS traffic lights) or absent (GNOME Adwaita-CSD), so JS-side rects
/// are never consulted.
///
/// Returns `Platform("subclass not installed …")` on Windows when called
/// before `chrome.applyTitleBar({ style: 'overlay' | 'transparent' })`. The
/// JS layer treats that as a hard error so consumers fix the call ordering
/// rather than papering over a silent miss.
#[tauri::command]
pub async fn chrome_set_caption_button_rects<R: Runtime>(
    app: AppHandle<R>,
    payload: CaptionButtonRectsPayload,
) -> Result<()> {
    let label = payload.label.clone().unwrap_or_else(|| "main".into());
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| PluginError::WindowNotFound(label))?;
    let rects = CaptionButtonRects {
        min: payload.min,
        max: payload.max,
        close: payload.close,
    };
    platform::set_caption_button_rects(&app, &window, &rects)
}

/// Push a declarative menu schema to the Rust reconciler.
///
/// Routing — see [`crate::menu::apply`]:
/// - **Linux + global-menu host live**: registers the schema with the DE via
///   the freedesktop dbusmenu protocol on the session bus. KDE Plasma's
///   Global Menu plasmoid (or any other Registrar-aware DE) renders the menu
///   in its global menu bar; the in-process `tauri::menu::Menu` is left
///   untouched. See [task 22](../../docs/tasks/22-linux-global-menu.md).
/// - **macOS / Windows / Linux without Registrar**: builds a fresh
///   `tauri::menu::Menu` on first call and applies minimal mutations on
///   subsequent calls. See [task 15](../../docs/tasks/15-menu-reconciler.md).
///
/// Menu actions are forwarded as `native-ui://menu-action` events with
/// `{ id }` payloads regardless of which path the schema took.
#[tauri::command]
pub async fn menu_apply_declarative<R: Runtime>(
    app: AppHandle<R>,
    schema: MenuSchema,
) -> Result<()> {
    menu::apply(&app, &schema).await
}

/// Push a declarative tray schema to the Rust reconciler. Builds the tray
/// icon on first call and applies minimal mutations on subsequent calls
/// (icon, tooltip, menu) — see
/// [task 17](../../docs/tasks/17-tray-reconciler.md). On Linux, tooltip is
/// silently skipped per `docs/design/05-platform-linux.md#system-tray`.
///
/// Tray menu actions are forwarded as `native-ui://tray-action` events with
/// `{ id }` payloads — listeners are wired in
/// [`crate::tray::reconciler::build_fresh`].
#[tauri::command]
pub async fn tray_apply_declarative<R: Runtime>(
    app: AppHandle<R>,
    schema: TraySchema,
) -> Result<()> {
    tray::apply(&app, &schema)
}
