// SPDX-License-Identifier: MIT OR Apache-2.0

//! Declarative menu reconciler.
//!
//! Owns the diff/build helpers shared by the application menu (task 15) and
//! the tray's submenu (task 17). Consumers describe their menu as data via
//! [`crate::models::MenuSchema`]; the reconciler maintains the live
//! `tauri::menu::Menu` with minimal mutations.
//!
//! Task 17 only consumes [`reconciler::build_menu`] (so the tray builder can
//! attach a freshly-built menu) and [`reconciler::diff_and_mutate`] (so the
//! tray can mutate the live menu in place on Linux without recreating it
//! — see `docs/design/05-platform-linux.md#system-tray`). Task 15 adds the
//! `menu_apply_declarative` IPC command and accepted-by-design auto-mapping
//! for the application menu.
//!
//! See `docs/design/07-menu-and-tray.md`.

pub mod reconciler;

use tauri::{AppHandle, Runtime};

use crate::{models::MenuSchema, Result};

/// Apply a [`MenuSchema`] to the application menu.
///
/// Routing precedence:
/// 1. **Linux + global-menu host live** — register / update via the freedesktop
///    dbusmenu protocol on the session bus
///    ([`crate::platform::linux::menu_apply_dbusmenu`]). The DE renders the menu
///    in its global bar; the in-process `tauri::menu::Menu` is left untouched
///    so consumers can still attach context menus to specific windows via
///    `Manager::menu()` if they want. Wired through
///    [`crate::platform::menu_apply_declarative`].
/// 2. **macOS / Windows / Linux without Registrar** — diff the schema against
///    the live `tauri::menu::Menu` (or build one on first call) via
///    [`reconciler::build_menu`] / [`reconciler::diff_and_mutate`]. See
///    [task 15](../../../docs/tasks/15-menu-reconciler.md).
pub async fn apply<R: Runtime>(app: &AppHandle<R>, schema: &MenuSchema) -> Result<()> {
    reconciler::validate_unique_ids(schema)?;

    if crate::platform::menu_apply_declarative(app, schema).await? {
        // Linux dbusmenu path consumed the schema in full.
        return Ok(());
    }

    match app.menu() {
        None => {
            let menu = reconciler::build_menu(app, schema)?;
            app.set_menu(menu)?;
        }
        Some(existing) => {
            reconciler::diff_and_mutate(app, &existing, schema)?;
        }
    }
    Ok(())
}
