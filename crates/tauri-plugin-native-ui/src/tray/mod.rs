// SPDX-License-Identifier: MIT OR Apache-2.0

//! Declarative tray reconciler.
//!
//! Mirrors the menu-reconciler pattern: consumers describe the tray icon,
//! tooltip, and submenu as data via [`crate::models::TraySchema`]; the
//! reconciler maintains the live `tauri::tray::TrayIcon` (id
//! `"native-ui-tray"`) with minimal mutations across successive applies.
//!
//! See `docs/design/07-menu-and-tray.md` and
//! [task 17](../../../docs/tasks/17-tray-reconciler.md).

pub mod reconciler;

pub use reconciler::apply;
