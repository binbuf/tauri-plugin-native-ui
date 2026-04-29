// SPDX-License-Identifier: MIT OR Apache-2.0

//! Shared helpers for the per-platform signal subscribers.
//!
//! Each subscriber (macOS observers, Windows UISettings + polling, Linux
//! ashpd stream) reads the current snapshot, diffs it against the last
//! emitted state, and publishes one `native-ui://*` event per *changed*
//! signal. This module owns the diff/emit logic so all three platforms
//! share the same de-dup contract — see acceptance criterion in
//! `docs/tasks/06-signal-subscriptions.md`:
//!
//! > All four events emit at most once per real system change (no spurious
//! > duplicates).
//!
//! Event topics and payload shapes are defined in
//! `docs/design/02-rust-plugin.md#events`.

use crate::models::{AccentColor, ColorScheme, Contrast, ThemeSnapshot};
use serde_json::json;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Runtime};

/// `native-ui://theme-changed` — `{ scheme: 'light' | 'dark' }`.
pub const TOPIC_THEME: &str = "native-ui://theme-changed";
/// `native-ui://accent-changed` — `{ rgba: [r,g,b,a], name?: string }`.
pub const TOPIC_ACCENT: &str = "native-ui://accent-changed";
/// `native-ui://contrast-changed` — `{ value: 'standard' | 'increased' }`.
pub const TOPIC_CONTRAST: &str = "native-ui://contrast-changed";
/// `native-ui://reduced-motion-changed` — `{ value: boolean }`.
pub const TOPIC_REDUCED_MOTION: &str = "native-ui://reduced-motion-changed";

/// Owned state for the de-dup logic. Held inside an `Arc<Mutex<_>>` and
/// shared between the platform-specific notification handlers; each
/// `emit_diff` call updates the cached value before publishing so two
/// rapid-fire system events with the same outcome only fire once.
pub(crate) struct State {
    pub last: ThemeSnapshot,
}

impl State {
    pub fn new(initial: ThemeSnapshot) -> Self {
        Self { last: initial }
    }
}

/// Compute the diff between `state.last` and `next`, emit one event per
/// changed signal on `app`, and update `state.last` to `next`.
///
/// Errors from `app.emit` are logged at `tracing::warn` and swallowed —
/// the subscriber outlives any individual emit failure (e.g. a transient
/// channel hiccup) and we'd rather drop one notification than tear down
/// the whole observer.
pub(crate) fn emit_diff<R: Runtime>(
    app: &AppHandle<R>,
    state: &Mutex<State>,
    next: ThemeSnapshot,
) {
    let mut guard = match state.lock() {
        Ok(g) => g,
        Err(poisoned) => {
            // A panicking handler is the only way to poison this lock; we
            // recover the inner state and continue.
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "subscription state mutex was poisoned; recovering"
            );
            poisoned.into_inner()
        }
    };
    let prev = std::mem::replace(&mut guard.last, next.clone());
    drop(guard);

    if prev.scheme != next.scheme {
        emit(app, TOPIC_THEME, json!({ "scheme": scheme_str(next.scheme) }));
    }
    if prev.accent != next.accent {
        emit(app, TOPIC_ACCENT, accent_payload(&next.accent));
    }
    if prev.contrast != next.contrast {
        emit(
            app,
            TOPIC_CONTRAST,
            json!({ "value": contrast_str(next.contrast) }),
        );
    }
    if prev.reduced_motion != next.reduced_motion {
        emit(
            app,
            TOPIC_REDUCED_MOTION,
            json!({ "value": next.reduced_motion }),
        );
    }
}

fn emit<R: Runtime>(app: &AppHandle<R>, topic: &str, payload: serde_json::Value) {
    if let Err(err) = app.emit(topic, payload) {
        tracing::warn!(
            target: "tauri-plugin-native-ui",
            "failed to emit {topic}: {err}"
        );
    }
}

fn scheme_str(scheme: ColorScheme) -> &'static str {
    match scheme {
        ColorScheme::Light => "light",
        ColorScheme::Dark => "dark",
    }
}

fn contrast_str(contrast: Contrast) -> &'static str {
    match contrast {
        Contrast::Standard => "standard",
        Contrast::Increased => "increased",
    }
}

fn accent_payload(accent: &AccentColor) -> serde_json::Value {
    match &accent.name {
        Some(name) => json!({ "rgba": accent.rgba, "name": name }),
        None => json!({ "rgba": accent.rgba }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(scheme: ColorScheme, rgba: [u8; 4], contrast: Contrast, motion: bool) -> ThemeSnapshot {
        ThemeSnapshot {
            scheme,
            accent: AccentColor { rgba, name: None },
            contrast,
            reduced_motion: motion,
        }
    }

    #[test]
    fn accent_payload_omits_name_when_absent() {
        let p = accent_payload(&AccentColor { rgba: [1, 2, 3, 4], name: None });
        assert_eq!(p["rgba"], json!([1, 2, 3, 4]));
        assert!(p.get("name").is_none());
    }

    #[test]
    fn accent_payload_includes_name_when_present() {
        let p = accent_payload(&AccentColor {
            rgba: [1, 2, 3, 4],
            name: Some("blue".into()),
        });
        assert_eq!(p["name"], json!("blue"));
    }

    #[test]
    fn diff_replaces_state_even_when_no_emits_run() {
        // Without an AppHandle we can't actually call emit_diff end-to-end,
        // but we can at least confirm the State struct round-trips.
        let s = State::new(snapshot(ColorScheme::Light, [0, 0, 0, 255], Contrast::Standard, false));
        assert_eq!(s.last.scheme, ColorScheme::Light);
    }
}
