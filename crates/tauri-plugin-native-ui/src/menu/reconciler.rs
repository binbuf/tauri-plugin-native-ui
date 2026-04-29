// SPDX-License-Identifier: MIT OR Apache-2.0

//! Menu reconciliation primitives shared by the application-menu and tray-menu
//! flows. The diff algorithm matches by `id` and is position-stable; reordering
//! produces remove + insert pairs. See `docs/design/07-menu-and-tray.md` and
//! [task 15](../../../docs/tasks/15-menu-reconciler.md) for the full design.
//!
//! Task 17 (tray reconciler) is the first consumer — it only needs
//! [`build_menu`] (to attach a fresh menu to the tray icon on first apply) and
//! [`diff_and_mutate`] (to mutate the live tray menu in place on Linux, where
//! tray menus cannot be removed once set, only mutated). Task 15 wires the
//! same helpers to `app.menu()` / `app.set_menu()` for the application menu.

use std::collections::HashSet;

use tauri::{
    menu::{
        CheckMenuItem, IsMenuItem, Menu, MenuBuilder, MenuItem, MenuItemKind, PredefinedMenuItem,
        Submenu, SubmenuBuilder,
    },
    AppHandle, Runtime,
};

use crate::{
    error::PluginError,
    models::{
        CheckItemNode, ItemNode, MenuItemNode, MenuSchema, PredefinedItemNode, PredefinedKind,
        SubmenuNode,
    },
    Result,
};

/// Validate that every `Item` / `Check` / `Submenu` `id` in the schema is
/// unique. Predefined items and separators are excluded — Tauri auto-assigns
/// ids for predefined items, and separators have none.
pub fn validate_unique_ids(schema: &MenuSchema) -> Result<()> {
    let mut seen = HashSet::new();
    fn walk<'a>(items: &'a [MenuItemNode], seen: &mut HashSet<&'a str>) -> Result<()> {
        for node in items {
            match node {
                MenuItemNode::Submenu(s) => {
                    if !seen.insert(s.id.as_str()) {
                        return Err(PluginError::InvalidArgument(format!(
                            "duplicate menu id {:?}",
                            s.id
                        )));
                    }
                    walk(&s.items, seen)?;
                }
                MenuItemNode::Item(i) => {
                    if !seen.insert(i.id.as_str()) {
                        return Err(PluginError::InvalidArgument(format!(
                            "duplicate menu id {:?}",
                            i.id
                        )));
                    }
                }
                MenuItemNode::Check(c) => {
                    if !seen.insert(c.id.as_str()) {
                        return Err(PluginError::InvalidArgument(format!(
                            "duplicate menu id {:?}",
                            c.id
                        )));
                    }
                }
                MenuItemNode::Predefined(_) | MenuItemNode::Separator => {}
            }
        }
        Ok(())
    }
    walk(&schema.items, &mut seen)
}

/// Build a fresh `tauri::menu::Menu` from the schema. Used by the tray
/// reconciler on first apply, and by task 15 when `app.menu()` is `None`.
///
/// Builds an empty `Menu` first, then appends children — this avoids passing
/// the lifetime-and-Manager-parameterized `MenuBuilder` through helper
/// functions, which Rust can't infer cleanly.
pub fn build_menu<R: Runtime>(app: &AppHandle<R>, schema: &MenuSchema) -> Result<Menu<R>> {
    validate_unique_ids(schema)?;
    let menu = MenuBuilder::new(app).build()?;
    for node in &schema.items {
        append_to_menu(app, &menu, node)?;
    }
    Ok(menu)
}

fn append_to_menu<R: Runtime>(
    app: &AppHandle<R>,
    menu: &Menu<R>,
    node: &MenuItemNode,
) -> Result<()> {
    match node {
        MenuItemNode::Submenu(s) => {
            menu.append(&build_submenu(app, s)?)?;
        }
        MenuItemNode::Item(i) => {
            menu.append(&build_item(app, i)?)?;
        }
        MenuItemNode::Check(c) => {
            menu.append(&build_check(app, c)?)?;
        }
        MenuItemNode::Predefined(p) => {
            if let Some(item) = build_predefined(app, p)? {
                menu.append(&item)?;
            }
        }
        MenuItemNode::Separator => {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
        }
    }
    Ok(())
}

fn build_submenu<R: Runtime>(app: &AppHandle<R>, node: &SubmenuNode) -> Result<Submenu<R>> {
    // Build empty + append for the same reason as `build_menu`: typed pass-
    // through of `SubmenuBuilder<'m, R, M>` is awkward and the Tauri docs'
    // canonical pattern uses `Submenu::with_id` + `append` instead.
    let submenu = SubmenuBuilder::with_id(app, &node.id, &node.label)
        .enabled(node.enabled.unwrap_or(true))
        .build()?;
    for child in &node.items {
        append_to_submenu(app, &submenu, child)?;
    }
    Ok(submenu)
}

fn append_to_submenu<R: Runtime>(
    app: &AppHandle<R>,
    submenu: &Submenu<R>,
    node: &MenuItemNode,
) -> Result<()> {
    match node {
        MenuItemNode::Submenu(s) => {
            submenu.append(&build_submenu(app, s)?)?;
        }
        MenuItemNode::Item(i) => {
            submenu.append(&build_item(app, i)?)?;
        }
        MenuItemNode::Check(c) => {
            submenu.append(&build_check(app, c)?)?;
        }
        MenuItemNode::Predefined(p) => {
            if let Some(item) = build_predefined(app, p)? {
                submenu.append(&item)?;
            }
        }
        MenuItemNode::Separator => {
            submenu.append(&PredefinedMenuItem::separator(app)?)?;
        }
    }
    Ok(())
}

fn build_item<R: Runtime>(app: &AppHandle<R>, node: &ItemNode) -> Result<MenuItem<R>> {
    Ok(MenuItem::with_id(
        app,
        &node.id,
        &node.label,
        node.enabled.unwrap_or(true),
        node.accelerator.as_deref(),
    )?)
}

fn build_check<R: Runtime>(app: &AppHandle<R>, node: &CheckItemNode) -> Result<CheckMenuItem<R>> {
    Ok(CheckMenuItem::with_id(
        app,
        &node.id,
        &node.label,
        node.enabled.unwrap_or(true),
        node.checked.unwrap_or(false),
        node.accelerator.as_deref(),
    )?)
}

/// Map a `PredefinedKind` to a `PredefinedMenuItem`, returning `Ok(None)` for
/// macOS-only items on non-macOS hosts so they're filtered as a no-op rather
/// than a hard error. `Help` is rejected — there is no Tauri predefined for
/// it; consumers model Help with a regular [`ItemNode`].
pub fn build_predefined<R: Runtime>(
    app: &AppHandle<R>,
    node: &PredefinedItemNode,
) -> Result<Option<PredefinedMenuItem<R>>> {
    use PredefinedKind::*;
    let item = match node.kind {
        Separator => PredefinedMenuItem::separator(app)?,
        Copy => PredefinedMenuItem::copy(app, None)?,
        Cut => PredefinedMenuItem::cut(app, None)?,
        Paste => PredefinedMenuItem::paste(app, None)?,
        SelectAll => PredefinedMenuItem::select_all(app, None)?,
        Undo => PredefinedMenuItem::undo(app, None)?,
        Redo => PredefinedMenuItem::redo(app, None)?,
        Minimize => PredefinedMenuItem::minimize(app, None)?,
        Maximize => PredefinedMenuItem::maximize(app, None)?,
        Fullscreen => PredefinedMenuItem::fullscreen(app, None)?,
        CloseWindow => PredefinedMenuItem::close_window(app, None)?,
        Quit => PredefinedMenuItem::quit(app, None)?,
        // macOS-only kinds: filter to no-op on Win/Linux per
        // `docs/design/07-menu-and-tray.md`. The Tauri builders are still
        // available cross-platform but the OS rendering is a noop on
        // Win/Linux — we strip them to keep the menu free of orphan slots.
        Hide => {
            if cfg!(target_os = "macos") {
                PredefinedMenuItem::hide(app, None)?
            } else {
                return Ok(None);
            }
        }
        HideOthers => {
            if cfg!(target_os = "macos") {
                PredefinedMenuItem::hide_others(app, None)?
            } else {
                return Ok(None);
            }
        }
        ShowAll => {
            if cfg!(target_os = "macos") {
                PredefinedMenuItem::show_all(app, None)?
            } else {
                return Ok(None);
            }
        }
        About => {
            if cfg!(target_os = "macos") {
                PredefinedMenuItem::about(app, None, None)?
            } else {
                return Ok(None);
            }
        }
        Services => {
            if cfg!(target_os = "macos") {
                PredefinedMenuItem::services(app, None)?
            } else {
                return Ok(None);
            }
        }
        Help => {
            return Err(PluginError::Unsupported(
                "PredefinedKind::Help is not a Tauri predefined; use a regular item",
            ));
        }
    };
    Ok(Some(item))
}

/// Diff `schema` against the live `target` menu and apply minimal mutations.
///
/// MVP behaviour:
/// - Items in `target` not present in `schema` (matched by `id`) are removed.
/// - Items in `schema` not present in `target` are appended in schema order.
/// - Items present in both have their `text`/`enabled`/`checked`/`accelerator`
///   updated when the schema disagrees with the live state.
/// - Submenus recurse using the same algorithm.
///
/// Reordering, predefined-item identity matching, and the Criterion-tracked
/// minimum-operation guarantee in [task 15](../../../docs/tasks/15-menu-reconciler.md)
/// land with that task. Task 17 only needs correctness for the tray's typical
/// "small menu, occasional mutations" workload — see acceptance criteria
/// `docs/tasks/17-tray-reconciler.md`.
pub fn diff_and_mutate<R: Runtime>(
    app: &AppHandle<R>,
    target: &Menu<R>,
    schema: &MenuSchema,
) -> Result<()> {
    validate_unique_ids(schema)?;
    diff_menu_level(app, target, &schema.items)
}

fn diff_menu_level<R: Runtime>(
    app: &AppHandle<R>,
    target: &Menu<R>,
    desired: &[MenuItemNode],
) -> Result<()> {
    let existing = target.items()?;
    let desired_ids: HashSet<&str> = desired
        .iter()
        .filter_map(node_id)
        .collect();

    // Remove items present in `existing` but no longer in `desired`. Items
    // without a matching id (separators, predefined) are pruned conservatively
    // — they'll be re-added in the append pass below.
    for kind in &existing {
        let drop_it = match kind {
            MenuItemKind::MenuItem(i) => !desired_ids.contains(i.id().0.as_str()),
            MenuItemKind::Submenu(s) => !desired_ids.contains(s.id().0.as_str()),
            MenuItemKind::Check(c) => !desired_ids.contains(c.id().0.as_str()),
            MenuItemKind::Predefined(_) | MenuItemKind::Icon(_) => true,
        };
        if drop_it {
            target.remove(kind.inner_dyn())?;
        }
    }

    // Append-or-update pass: for each desired node, either find an existing
    // match by id and patch in place, or build + append.
    for node in desired {
        match node {
            MenuItemNode::Submenu(s) => match find_submenu_by_id(target, &s.id)? {
                Some(existing_sub) => {
                    if existing_sub.text()? != s.label {
                        existing_sub.set_text(&s.label)?;
                    }
                    if let Some(enabled) = s.enabled {
                        if existing_sub.is_enabled()? != enabled {
                            existing_sub.set_enabled(enabled)?;
                        }
                    }
                    diff_submenu_level(app, &existing_sub, &s.items)?;
                }
                None => {
                    target.append(&build_submenu(app, s)?)?;
                }
            },
            MenuItemNode::Item(i) => match find_item_by_id(target, &i.id)? {
                Some(existing_item) => patch_item(&existing_item, i)?,
                None => {
                    target.append(&build_item(app, i)?)?;
                }
            },
            MenuItemNode::Check(c) => match find_check_by_id(target, &c.id)? {
                Some(existing_check) => patch_check(&existing_check, c)?,
                None => {
                    target.append(&build_check(app, c)?)?;
                }
            },
            MenuItemNode::Predefined(p) => {
                if let Some(item) = build_predefined(app, p)? {
                    target.append(&item)?;
                }
            }
            MenuItemNode::Separator => {
                target.append(&PredefinedMenuItem::separator(app)?)?;
            }
        }
    }
    Ok(())
}

fn diff_submenu_level<R: Runtime>(
    app: &AppHandle<R>,
    target: &Submenu<R>,
    desired: &[MenuItemNode],
) -> Result<()> {
    let existing = target.items()?;
    let desired_ids: HashSet<&str> = desired
        .iter()
        .filter_map(node_id)
        .collect();

    for kind in &existing {
        let drop_it = match kind {
            MenuItemKind::MenuItem(i) => !desired_ids.contains(i.id().0.as_str()),
            MenuItemKind::Submenu(s) => !desired_ids.contains(s.id().0.as_str()),
            MenuItemKind::Check(c) => !desired_ids.contains(c.id().0.as_str()),
            MenuItemKind::Predefined(_) | MenuItemKind::Icon(_) => true,
        };
        if drop_it {
            target.remove(kind.inner_dyn())?;
        }
    }

    for node in desired {
        match node {
            MenuItemNode::Submenu(s) => match find_submenu_in_submenu(target, &s.id)? {
                Some(existing_sub) => {
                    if existing_sub.text()? != s.label {
                        existing_sub.set_text(&s.label)?;
                    }
                    if let Some(enabled) = s.enabled {
                        if existing_sub.is_enabled()? != enabled {
                            existing_sub.set_enabled(enabled)?;
                        }
                    }
                    diff_submenu_level(app, &existing_sub, &s.items)?;
                }
                None => {
                    target.append(&build_submenu(app, s)?)?;
                }
            },
            MenuItemNode::Item(i) => match find_item_in_submenu(target, &i.id)? {
                Some(existing_item) => patch_item(&existing_item, i)?,
                None => {
                    target.append(&build_item(app, i)?)?;
                }
            },
            MenuItemNode::Check(c) => match find_check_in_submenu(target, &c.id)? {
                Some(existing_check) => patch_check(&existing_check, c)?,
                None => {
                    target.append(&build_check(app, c)?)?;
                }
            },
            MenuItemNode::Predefined(p) => {
                if let Some(item) = build_predefined(app, p)? {
                    target.append(&item)?;
                }
            }
            MenuItemNode::Separator => {
                target.append(&PredefinedMenuItem::separator(app)?)?;
            }
        }
    }
    Ok(())
}

fn node_id(node: &MenuItemNode) -> Option<&str> {
    match node {
        MenuItemNode::Submenu(s) => Some(s.id.as_str()),
        MenuItemNode::Item(i) => Some(i.id.as_str()),
        MenuItemNode::Check(c) => Some(c.id.as_str()),
        MenuItemNode::Predefined(_) | MenuItemNode::Separator => None,
    }
}

fn find_submenu_by_id<R: Runtime>(menu: &Menu<R>, id: &str) -> Result<Option<Submenu<R>>> {
    for kind in menu.items()? {
        if let MenuItemKind::Submenu(s) = kind {
            if s.id().0 == id {
                return Ok(Some(s));
            }
        }
    }
    Ok(None)
}

fn find_item_by_id<R: Runtime>(menu: &Menu<R>, id: &str) -> Result<Option<MenuItem<R>>> {
    for kind in menu.items()? {
        if let MenuItemKind::MenuItem(i) = kind {
            if i.id().0 == id {
                return Ok(Some(i));
            }
        }
    }
    Ok(None)
}

fn find_check_by_id<R: Runtime>(menu: &Menu<R>, id: &str) -> Result<Option<CheckMenuItem<R>>> {
    for kind in menu.items()? {
        if let MenuItemKind::Check(c) = kind {
            if c.id().0 == id {
                return Ok(Some(c));
            }
        }
    }
    Ok(None)
}

fn find_submenu_in_submenu<R: Runtime>(
    parent: &Submenu<R>,
    id: &str,
) -> Result<Option<Submenu<R>>> {
    for kind in parent.items()? {
        if let MenuItemKind::Submenu(s) = kind {
            if s.id().0 == id {
                return Ok(Some(s));
            }
        }
    }
    Ok(None)
}

fn find_item_in_submenu<R: Runtime>(parent: &Submenu<R>, id: &str) -> Result<Option<MenuItem<R>>> {
    for kind in parent.items()? {
        if let MenuItemKind::MenuItem(i) = kind {
            if i.id().0 == id {
                return Ok(Some(i));
            }
        }
    }
    Ok(None)
}

fn find_check_in_submenu<R: Runtime>(
    parent: &Submenu<R>,
    id: &str,
) -> Result<Option<CheckMenuItem<R>>> {
    for kind in parent.items()? {
        if let MenuItemKind::Check(c) = kind {
            if c.id().0 == id {
                return Ok(Some(c));
            }
        }
    }
    Ok(None)
}

fn patch_item<R: Runtime>(existing: &MenuItem<R>, desired: &ItemNode) -> Result<()> {
    if existing.text()? != desired.label {
        existing.set_text(&desired.label)?;
    }
    let enabled = desired.enabled.unwrap_or(true);
    if existing.is_enabled()? != enabled {
        existing.set_enabled(enabled)?;
    }
    existing.set_accelerator(desired.accelerator.as_deref())?;
    Ok(())
}

fn patch_check<R: Runtime>(existing: &CheckMenuItem<R>, desired: &CheckItemNode) -> Result<()> {
    if existing.text()? != desired.label {
        existing.set_text(&desired.label)?;
    }
    let enabled = desired.enabled.unwrap_or(true);
    if existing.is_enabled()? != enabled {
        existing.set_enabled(enabled)?;
    }
    let checked = desired.checked.unwrap_or(false);
    if existing.is_checked()? != checked {
        existing.set_checked(checked)?;
    }
    existing.set_accelerator(desired.accelerator.as_deref())?;
    Ok(())
}

/// Glue trait so the inner `&dyn IsMenuItem<R>` for a `MenuItemKind` can be
/// passed to `Menu::remove`. Tauri exposes this through the kind variants but
/// not as a single accessor — wrap it here to keep the diff loop readable.
trait MenuItemKindExt<R: Runtime> {
    fn inner_dyn(&self) -> &dyn IsMenuItem<R>;
}

impl<R: Runtime> MenuItemKindExt<R> for MenuItemKind<R> {
    fn inner_dyn(&self) -> &dyn IsMenuItem<R> {
        match self {
            MenuItemKind::MenuItem(i) => i,
            MenuItemKind::Submenu(s) => s,
            MenuItemKind::Predefined(p) => p,
            MenuItemKind::Check(c) => c,
            MenuItemKind::Icon(i) => i,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str) -> MenuItemNode {
        MenuItemNode::Item(ItemNode {
            id: id.into(),
            label: id.into(),
            enabled: None,
            accelerator: None,
            icon_name: None,
        })
    }

    #[test]
    fn validate_rejects_duplicate_ids_at_same_level() {
        let schema = MenuSchema {
            items: vec![item("a"), item("a")],
        };
        let err = validate_unique_ids(&schema).unwrap_err();
        assert!(matches!(err, PluginError::InvalidArgument(_)));
    }

    #[test]
    fn validate_rejects_duplicate_ids_across_levels() {
        let schema = MenuSchema {
            items: vec![
                item("file"),
                MenuItemNode::Submenu(SubmenuNode {
                    id: "edit".into(),
                    label: "Edit".into(),
                    enabled: None,
                    mnemonic: None,
                    items: vec![item("file")],
                }),
            ],
        };
        let err = validate_unique_ids(&schema).unwrap_err();
        assert!(matches!(err, PluginError::InvalidArgument(_)));
    }

    #[test]
    fn validate_accepts_unique_ids_with_predefined_and_separator() {
        let schema = MenuSchema {
            items: vec![
                item("file"),
                MenuItemNode::Predefined(PredefinedItemNode {
                    kind: PredefinedKind::Quit,
                }),
                MenuItemNode::Separator,
                item("edit"),
            ],
        };
        validate_unique_ids(&schema).expect("schema is unique");
    }
}
