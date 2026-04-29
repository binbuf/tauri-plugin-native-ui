// SPDX-License-Identifier: MIT OR Apache-2.0

//! tauri-plugin-native-ui — Tauri 2 plugin for native chrome, menus, tray,
//! theming, and platform information.
//!
//! See `docs/design/02-rust-plugin.md` for the full design. Consumers wire
//! the plugin into their Tauri builder:
//!
//! ```ignore
//! fn main() {
//!     tauri::Builder::default()
//!         .plugin(tauri_plugin_native_ui::init())
//!         .run(tauri::generate_context!())
//!         .expect("error while running tauri application");
//! }
//! ```

mod commands;
mod desktop;
mod error;
mod icons;
// `pub` so benches (`benches/menu_reconcile.rs`) can call into
// `tauri_plugin_native_ui::menu::reconciler::*` without exposing them via the
// public API surface — same pattern as `platform` below.
pub mod menu;
mod models;
// `pub` so integration tests (e.g. `tests/platform_info.rs`) can call into
// `tauri_plugin_native_ui::platform::platform_info()` without having to go
// through Tauri's IPC harness.
pub mod platform;
mod tray;

pub use error::{PluginError, Result};
pub use models::*;

use tauri::{
    plugin::{Builder as TauriPluginBuilder, TauriPlugin},
    Manager, Runtime,
};

/// Shared, app-lifetime plugin state. Exposed via Tauri's
/// `Manager::manage`; commands pull it out as `tauri::State<'_, PluginState>`.
///
/// `safe_mode` mirrors the value chosen on the [`Builder`]. It governs
/// whether macOS commands are allowed to call into the private-API
/// vibrancy / Liquid-Glass code paths — see
/// `docs/design/03-platform-macos.md#app-store-eligibility-and-safe-mode`.
///
/// `win_z_fallback` opts every window out of the Win 11 Snap-Layouts HWND
/// subclass (task 14). When `true`, custom-chrome windows skip
/// `SetWindowSubclass` and the consumer's HTML maximize button must
/// synthesize a Win+Z keystroke on click instead — the workaround used by
/// `tauri-plugin-decorum`. Default `false` (full subclass). See
/// `docs/design/14-risks.md#risk-1--win-11-snap-layouts-is-the-largest-engineering-risk`.
#[derive(Debug, Clone)]
pub struct PluginState {
    pub safe_mode: bool,
    pub win_z_fallback: bool,
}

/// Builder for the `native-ui` plugin.
///
/// Use [`Builder::new`] for default settings (safe mode follows the
/// `macos-private-api` Cargo feature) or [`Builder::safe_mode`] to override.
/// Call [`Builder::build`] to produce the [`TauriPlugin`] handle.
pub struct Builder {
    safe_mode: bool,
    win_z_fallback: bool,
}

impl Builder {
    /// Create a new builder. Safe mode defaults to `true` unless the
    /// `macos-private-api` feature is enabled — see
    /// `docs/design/03-platform-macos.md#app-store-eligibility-and-safe-mode`.
    pub fn new() -> Self {
        Self {
            safe_mode: cfg!(not(feature = "macos-private-api")),
            win_z_fallback: false,
        }
    }

    /// Force safe mode on or off, overriding the feature-flag default.
    /// When `true`, the plugin uses only App-Store-eligible code paths
    /// (no `macOSPrivateApi`, no vibrancy / liquid-glass).
    pub fn safe_mode(mut self, enabled: bool) -> Self {
        self.safe_mode = enabled;
        self
    }

    /// Opt every custom-chrome window out of the Win 11 Snap-Layouts HWND
    /// subclass and rely on a Win+Z keystroke synthesizer instead.
    ///
    /// The default (`false`) installs the full subclass — see
    /// [task 14](../../../docs/tasks/14-windows-snap-layouts.md). Flip to
    /// `true` only as an escape hatch (e.g. interop with another plugin
    /// that already subclasses the same HWND, or shipping on a hardened
    /// kiosk image where `SetWindowSubclass` is unavailable). No-op on
    /// macOS / Linux.
    pub fn win_z_fallback(mut self, enabled: bool) -> Self {
        self.win_z_fallback = enabled;
        self
    }

    /// Build the Tauri plugin. Currently registers no commands — the
    /// `invoke_handler` list is populated in tasks 04+.
    pub fn build<R: Runtime>(self) -> TauriPlugin<R> {
        // Read the current theme snapshot once at plugin-build time so we can
        // inject initial values into every webview *before first paint* — see
        // docs/design/08-theming.md#initial-values-avoid-runtime-token-computation.
        // Re-reading on every webview-ready callback would be more accurate
        // for late-opened windows, but the JS adapter's event subscriber
        // catches any drift on `native-ui://theme-changed` etc. The flash this
        // prevents is only the first-paint one.
        let init_script = desktop::initial_values_script(&platform::theme_snapshot());
        TauriPluginBuilder::new("native-ui")
            .invoke_handler(tauri::generate_handler![
                // Commands populated incrementally in tasks 04+. See
                // docs/design/02-rust-plugin.md#command-surface.
                commands::platform_info,
                commands::theme_get,
                commands::theme_subscribe,
                commands::chrome_apply_titlebar,
                commands::chrome_apply_backdrop,
                commands::chrome_set_caption_button_rects,
                commands::menu_apply_declarative,
                commands::tray_apply_declarative,
            ])
            .js_init_script(init_script)
            .setup(move |app, _api| {
                // Stash safe-mode for commands that need to branch on it
                // (e.g. `chrome_apply_backdrop` — see
                // docs/design/03-platform-macos.md#app-store-eligibility-and-safe-mode).
                app.manage(PluginState {
                    safe_mode: self.safe_mode,
                    win_z_fallback: self.win_z_fallback,
                });
                desktop::init(app, self.safe_mode)?;
                Ok(())
            })
            .build()
    }
}

impl Default for Builder {
    fn default() -> Self {
        Self::new()
    }
}

/// Convenience constructor — `Builder::new().build()`.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new().build()
}

/// Hop to the AppKit main thread, run `f`, and return its result synchronously.
///
/// All AppKit reads (NSApplication, NSColor, NSWorkspace, …) must happen on
/// the main thread; Tauri commands run on a tokio worker by default. This
/// helper wraps `app.run_on_main_thread` with an `mpsc::channel` so callers
/// can use the result inline.
///
/// Lives in `lib.rs` (not `platform/macos.rs`) so future tasks — accent
/// observers, traffic-light positioning, vibrancy application — can reuse the
/// same helper without re-implementing the channel dance. See
/// `docs/design/03-platform-macos.md#threading`.
#[cfg(target_os = "macos")]
pub(crate) fn with_main_thread<R, F, T>(app: &tauri::AppHandle<R>, f: F) -> Result<T>
where
    R: Runtime,
    F: FnOnce(objc2::MainThreadMarker) -> T + Send + 'static,
    T: Send + 'static,
{
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        // SAFETY: `run_on_main_thread` posts to NSApp's main runloop, so by
        // the time this closure executes we are on AppKit's main thread.
        let mtm = objc2::MainThreadMarker::new()
            .expect("run_on_main_thread did not run on the main thread");
        let _ = tx.send(f(mtm));
    })?;
    rx.recv()
        .map_err(|e| PluginError::Platform(format!("main-thread channel: {e}")))
}
