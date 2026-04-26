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
mod models;
mod platform;

pub use error::{PluginError, Result};
pub use models::*;

use tauri::{
    plugin::{Builder as TauriPluginBuilder, TauriPlugin},
    Runtime,
};

/// Builder for the `native-ui` plugin.
///
/// Use [`Builder::new`] for default settings (safe mode follows the
/// `macos-private-api` Cargo feature) or [`Builder::safe_mode`] to override.
/// Call [`Builder::build`] to produce the [`TauriPlugin`] handle.
pub struct Builder {
    safe_mode: bool,
}

impl Builder {
    /// Create a new builder. Safe mode defaults to `true` unless the
    /// `macos-private-api` feature is enabled — see
    /// `docs/design/03-platform-macos.md#app-store-eligibility-and-safe-mode`.
    pub fn new() -> Self {
        Self {
            safe_mode: cfg!(not(feature = "macos-private-api")),
        }
    }

    /// Force safe mode on or off, overriding the feature-flag default.
    /// When `true`, the plugin uses only App-Store-eligible code paths
    /// (no `macOSPrivateApi`, no vibrancy / liquid-glass).
    pub fn safe_mode(mut self, enabled: bool) -> Self {
        self.safe_mode = enabled;
        self
    }

    /// Build the Tauri plugin. Currently registers no commands — the
    /// `invoke_handler` list is populated in tasks 04+.
    pub fn build<R: Runtime>(self) -> TauriPlugin<R> {
        TauriPluginBuilder::new("native-ui")
            .invoke_handler(tauri::generate_handler![
                // Commands populated in tasks 04+. See
                // docs/design/02-rust-plugin.md#command-surface.
            ])
            .setup(move |app, _api| {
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
