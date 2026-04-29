// SPDX-License-Identifier: MIT OR Apache-2.0

//! Reconciler for the application's single system-tray icon.
//!
//! Maintains a `tauri::tray::TrayIcon` (id `"native-ui-tray"`) plus the last
//! applied [`TraySchema`] in a process-lifetime [`TrayRegistry`] managed on
//! the Tauri app. On subsequent applies, the registry's previous schema is
//! diffed against the new one and only the changed surfaces are mutated:
//!
//! - icon → `TrayIcon::set_icon`
//! - tooltip → `TrayIcon::set_tooltip` (silently skipped on Linux per
//!   `docs/design/05-platform-linux.md#system-tray`)
//! - menu → in-place mutation via [`crate::menu::reconciler::diff_and_mutate`]
//!   so Linux's "tray menu can't be removed once set" quirk is honoured —
//!   we never call `set_menu(None)`, only mutate the live menu's items.
//!
//! Event forwarding (`native-ui://tray-action`) is wired in
//! [`crate::desktop::init`] once the tray exists. We don't pre-register it on
//! the registry because Tauri's `on_menu_event` handler is per-tray and we
//! need a live `TrayIcon` handle to attach it.

use std::sync::Mutex;

use serde_json::json;
use tauri::{
    image::Image,
    menu::{Menu, MenuEvent},
    tray::{TrayIcon, TrayIconBuilder},
    AppHandle, Emitter, Manager, Runtime,
};

use crate::{
    error::PluginError,
    icons,
    menu::reconciler as menu_reconciler,
    models::{OperatingSystem, TraySchema, TrayIconBitmap},
    Result,
};

/// Compile-time host OS — picked at build time, not from a runtime probe,
/// so the tray-icon resolver doesn't have to reach into the
/// `platform_info()` cache (which reads PlatformInfo and is heavier than
/// we need here). Plenty good for size selection.
const fn host_os() -> OperatingSystem {
    if cfg!(target_os = "macos") {
        OperatingSystem::Macos
    } else if cfg!(target_os = "windows") {
        OperatingSystem::Windows
    } else {
        OperatingSystem::Linux
    }
}

/// Stable id for the single tray icon the plugin maintains. Surfaced as a
/// constant so consumers building integration tests can look it up directly
/// via `app.tray_by_id(...)`.
pub const TRAY_ID: &str = "native-ui-tray";

/// Event topic for tray menu actions. Mirrors `EVENTS.trayAction` in
/// `packages/tauri-bindings/src/events.ts`.
pub const TRAY_ACTION_TOPIC: &str = "native-ui://tray-action";

/// App-managed registry for the plugin's single tray icon. Held behind a
/// `Mutex` so commands invoked off the main thread can read/write the icon
/// handle and the cached previous schema. The `TrayIcon` itself is internally
/// reference-counted and clone-able (mutation methods hop to the AppKit /
/// muda main thread on their own), so leaking a clone of it past the lock
/// for an `on_menu_event` registration is sound.
pub struct TrayRegistry<R: Runtime> {
    inner: Mutex<Option<TrayState<R>>>,
}

struct TrayState<R: Runtime> {
    icon: TrayIcon<R>,
    /// Cached menu handle so [`menu_reconciler::diff_and_mutate`] can mutate
    /// in place without re-walking through Tauri's `Tray::menu()` accessor
    /// on every apply (`menu()` would return a fresh `Box<dyn ContextMenu>`
    /// that doesn't down-cast back to `Menu<R>`).
    menu: Option<Menu<R>>,
    previous: TraySchema,
}

impl<R: Runtime> TrayRegistry<R> {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

impl<R: Runtime> Default for TrayRegistry<R> {
    fn default() -> Self {
        Self::new()
    }
}

/// Stand the registry up at plugin-init time so [`apply`] can find it without
/// having to race a `Manager::manage` call. The on-menu-event forwarder is
/// registered lazily — on first [`apply`], when an actual `TrayIcon` exists.
pub fn register<R: Runtime>(app: &AppHandle<R>) {
    if app.try_state::<TrayRegistry<R>>().is_none() {
        app.manage(TrayRegistry::<R>::new());
    }
}

/// Apply a tray schema. Builds the tray icon on first call; on subsequent
/// calls, diffs the schema against the cached previous snapshot and applies
/// minimal mutations.
pub fn apply<R: Runtime>(app: &AppHandle<R>, schema: &TraySchema) -> Result<()> {
    register(app);
    let registry = app
        .try_state::<TrayRegistry<R>>()
        .ok_or_else(|| PluginError::Platform("tray registry missing".into()))?;
    let mut guard = registry.inner.lock().map_err(|e| {
        PluginError::Platform(format!("tray registry mutex poisoned: {e}"))
    })?;
    match guard.as_mut() {
        None => {
            let state = build_fresh(app, schema)?;
            *guard = Some(state);
        }
        Some(state) => {
            mutate(app, state, schema)?;
        }
    }
    Ok(())
}

fn build_fresh<R: Runtime>(app: &AppHandle<R>, schema: &TraySchema) -> Result<TrayState<R>> {
    let mut builder = TrayIconBuilder::<R>::with_id(TRAY_ID);

    // `iconRgba` wins when both are set — consumer-supplied bitmap is the
    // higher-precedence layer, mirroring the React adapter's prop order.
    if let Some(bitmap) = &schema.icon_rgba {
        builder = builder.icon(rgba_to_image(bitmap)?);
    } else if let Some(name) = &schema.icon_name {
        builder = builder.icon(icons::resolve_tray_icon(name, host_os())?);
    }

    if let Some(tooltip) = &schema.tooltip {
        if cfg!(target_os = "linux") {
            tracing::debug!(
                target: "tauri-plugin-native-ui",
                "tray tooltip is unsupported on Linux; skipping (silent no-op)"
            );
        } else {
            builder = builder.tooltip(tooltip);
        }
    }

    // Build the tray's menu first so we can attach it to the builder *and*
    // cache the typed handle for in-place mutation later. Tauri's
    // `TrayIconBuilder::menu` only borrows for the build phase, so cloning
    // here is purely for our cache.
    let menu = match &schema.menu {
        Some(menu_schema) => Some(menu_reconciler::build_menu(app, menu_schema)?),
        None => None,
    };
    if let Some(menu) = &menu {
        builder = builder.menu(menu);
    }

    #[cfg(target_os = "macos")]
    {
        // Template-image rendering — single-color, alpha-mask. Lets the tray
        // icon adapt to the OS's light/dark menu-bar background.
        builder = builder.icon_as_template(true);
    }

    let icon = builder.build(app)?;

    // Forward menu events from this tray on its own channel so subscribers
    // can disambiguate tray-menu actions from app-menu actions (which task 15
    // owns on `native-ui://menu-action`).
    let app_handle = app.clone();
    icon.on_menu_event(move |_app: &AppHandle<R>, event: MenuEvent| {
        if let Err(err) =
            app_handle.emit(TRAY_ACTION_TOPIC, json!({ "id": event.id().0 }))
        {
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "failed to emit native-ui://tray-action: {err}"
            );
        }
    });

    Ok(TrayState {
        icon,
        menu,
        previous: schema.clone(),
    })
}

fn mutate<R: Runtime>(
    app: &AppHandle<R>,
    state: &mut TrayState<R>,
    schema: &TraySchema,
) -> Result<()> {
    // Icon — only push when the inputs change. We compare both fields
    // (raw RGBA buffer + named lookup) by value: same approach as the
    // tooltip / menu branches below. Precedence mirrors `build_fresh`:
    // `iconRgba` wins when both are set.
    let icon_changed = schema.icon_rgba != state.previous.icon_rgba
        || schema.icon_name != state.previous.icon_name;
    if icon_changed {
        if let Some(bitmap) = &schema.icon_rgba {
            state.icon.set_icon(Some(rgba_to_image(bitmap)?))?;
        } else if let Some(name) = &schema.icon_name {
            state
                .icon
                .set_icon(Some(icons::resolve_tray_icon(name, host_os())?))?;
        } else {
            // Schema cleared the icon. `set_icon(None)` is best-effort: on
            // Linux the tray needs an icon for the indicator to show up, so
            // we log a warning and let Tauri decide.
            state.icon.set_icon(None)?;
        }
    }

    // Tooltip — Linux is silently skipped. We still cache the schema's
    // `tooltip` so a later swap *off* Linux behaves correctly if the user
    // moves between hosts.
    if schema.tooltip != state.previous.tooltip {
        if cfg!(target_os = "linux") {
            tracing::debug!(
                target: "tauri-plugin-native-ui",
                "tray tooltip is unsupported on Linux; skipping (silent no-op)"
            );
        } else {
            state.icon.set_tooltip(schema.tooltip.as_deref())?;
        }
    }

    // Menu — three states: had-none-want-none (no-op); had-none-want-some
    // (build + set_menu); had-some-want-some (mutate in place via the
    // reconciler so Linux's "menu can't be removed once set" rule is
    // satisfied automatically); had-some-want-none (Linux: keep the menu —
    // setting None has no effect there per Tauri docs; non-Linux: clear).
    match (state.menu.as_ref(), schema.menu.as_ref()) {
        (None, None) => {}
        (None, Some(menu_schema)) => {
            let menu = menu_reconciler::build_menu(app, menu_schema)?;
            state.icon.set_menu(Some(menu.clone()))?;
            state.menu = Some(menu);
        }
        (Some(existing_menu), Some(menu_schema)) => {
            menu_reconciler::diff_and_mutate(app, existing_menu, menu_schema)?;
        }
        (Some(_existing_menu), None) => {
            if cfg!(target_os = "linux") {
                tracing::debug!(
                    target: "tauri-plugin-native-ui",
                    "tray menu cannot be removed once set on Linux; ignoring schema.menu = None"
                );
            } else {
                state.icon.set_menu::<Menu<R>>(None)?;
                state.menu = None;
            }
        }
    }

    state.previous = schema.clone();
    Ok(())
}

fn rgba_to_image(bitmap: &TrayIconBitmap) -> Result<Image<'static>> {
    let expected = (bitmap.width as usize)
        .saturating_mul(bitmap.height as usize)
        .saturating_mul(4);
    if bitmap.rgba.len() != expected {
        return Err(PluginError::InvalidArgument(format!(
            "TrayIconBitmap.rgba length {} does not match width*height*4 ({expected})",
            bitmap.rgba.len()
        )));
    }
    Ok(Image::new_owned(
        bitmap.rgba.clone(),
        bitmap.width,
        bitmap.height,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TrayIconBitmap;

    #[test]
    fn rgba_length_validated() {
        let bad = TrayIconBitmap {
            rgba: vec![0; 8],
            width: 2,
            height: 2,
        };
        let err = rgba_to_image(&bad).unwrap_err();
        assert!(matches!(err, PluginError::InvalidArgument(_)));

        let ok = TrayIconBitmap {
            rgba: vec![0; 16],
            width: 2,
            height: 2,
        };
        rgba_to_image(&ok).expect("16 bytes for 2x2x4");
    }
}
