// SPDX-License-Identifier: MIT OR Apache-2.0

//! Cross-platform desktop adapter.
//!
//! Invoked from `Builder::build`'s `.setup` hook. Wires up:
//! 1. The per-platform signal subscribers (theme, accent, contrast,
//!    reduced-motion) — see `platform::subscribe`.
//! 2. An `eval` of the initial-values script on any webviews that are
//!    already open at setup time. (Webviews created *after* setup pick up
//!    the same script via `tauri::plugin::Builder::js_init_script`, set in
//!    `crate::Builder::build`.)
//!
//! See `docs/tasks/06-signal-subscriptions.md` and
//! `docs/design/08-theming.md#initial-values-avoid-runtime-token-computation`.

use crate::models::{ColorScheme, ThemeSnapshot};
use tauri::{AppHandle, Manager, Runtime};

/// Initialize the plugin on the current platform.
///
/// `safe_mode` mirrors `Builder::safe_mode`. Platform modules will branch on
/// it once they need to gate vibrancy / private-API code paths.
pub fn init<R: Runtime>(
    app: &AppHandle<R>,
    _safe_mode: bool,
) -> std::result::Result<(), Box<dyn std::error::Error>> {
    // On macOS, register the traffic-light delegate registry before
    // subscribing so the theme observer can read it on the very first
    // theme-changed notification. See `platform::macos_delegate`.
    #[cfg(target_os = "macos")]
    {
        app.manage(crate::platform::macos_delegate::DelegateRegistry::new());
    }

    // On Windows, stand up the subclass registry + caption-hover emitter
    // *before* any window is shown so `chrome.applyTitleBar({ style:
    // 'overlay' })` can install its subclass synchronously without a
    // managed-state lookup miss. See `platform/windows_subclass.rs`.
    #[cfg(target_os = "windows")]
    {
        app.manage(crate::platform::windows_subclass::SubclassRegistry::new());
        crate::platform::windows_subclass::register_emitter(app.clone());
    }

    // Wire up the per-OS subscribers. Each implementation owns its own
    // long-lived task / observer and emits `native-ui://*` events on the
    // app event bus. See docs/design/02-rust-plugin.md#events.
    crate::platform::subscribe(app.clone())?;

    // Apply the same initial-values script we registered via
    // `js_init_script` to any *already-open* webviews. In a typical Tauri
    // app the main window isn't created until after `.setup()` returns, so
    // this loop is usually empty — but it's the right thing to do for apps
    // that create webviews from another plugin's setup hook before ours.
    let snapshot = crate::platform::theme_snapshot();
    let script = initial_values_script(&snapshot);
    for (label, webview) in app.webview_windows() {
        if let Err(err) = webview.eval(&script) {
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "failed to inject initial theme values into existing webview {label}: {err}"
            );
        }
    }

    Ok(())
}

/// Build the JS snippet that primes `<html>` with the current theme snapshot
/// before first paint.
///
/// The snippet sets:
/// - `data-color-scheme` (matches the CSS attribute selectors in
///   `@native-ui/tokens`),
/// - `data-accent-{r,g,b}` (string mirrors for selector use),
/// - `--nui-accent-{r,g,b}` (CSS custom properties for `rgb()` / `rgba()`
///   composition without runtime channel splitting).
///
/// Made `pub(crate)` so `Builder::build` can register it via
/// `tauri::plugin::Builder::js_init_script` *and* `init` can re-apply it via
/// `webview.eval` for already-open windows.
pub(crate) fn initial_values_script(snapshot: &ThemeSnapshot) -> String {
    let scheme = match snapshot.scheme {
        ColorScheme::Dark => "dark",
        ColorScheme::Light => "light",
    };
    let [r, g, b, _a] = snapshot.accent.rgba;
    // No interpolation of untrusted data: `scheme` is a hard-coded string,
    // and `r`/`g`/`b` are `u8` integers — both safe to inline without
    // additional escaping.
    format!(
        r#"(function(){{
  var d=document.documentElement;
  if(!d) return;
  d.dataset.colorScheme='{scheme}';
  d.dataset.accentR='{r}';
  d.dataset.accentG='{g}';
  d.dataset.accentB='{b}';
  d.style.setProperty('--nui-accent-r','{r}');
  d.style.setProperty('--nui-accent-g','{g}');
  d.style.setProperty('--nui-accent-b','{b}');
}})();"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AccentColor, Contrast};

    #[test]
    fn script_emits_dark_scheme_and_accent_channels() {
        let snapshot = ThemeSnapshot {
            scheme: ColorScheme::Dark,
            accent: AccentColor {
                rgba: [10, 20, 30, 255],
                name: None,
            },
            contrast: Contrast::Standard,
            reduced_motion: false,
        };
        let script = initial_values_script(&snapshot);
        assert!(script.contains("colorScheme='dark'"));
        assert!(script.contains("accentR='10'"));
        assert!(script.contains("accentG='20'"));
        assert!(script.contains("accentB='30'"));
        assert!(script.contains("--nui-accent-r"));
    }

    #[test]
    fn script_emits_light_scheme_for_light_input() {
        let snapshot = ThemeSnapshot {
            scheme: ColorScheme::Light,
            accent: AccentColor {
                rgba: [0, 0, 0, 255],
                name: None,
            },
            contrast: Contrast::Standard,
            reduced_motion: false,
        };
        assert!(initial_values_script(&snapshot).contains("colorScheme='light'"));
    }
}
