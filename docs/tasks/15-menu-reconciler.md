---
status: complete
phase: menu-tray
depends-on: ["07", "08"]
implements:
  - ../design/07-menu-and-tray.md
---

# 15 — Declarative menu reconciler

## Goal

Implement `menu.applyDeclarative({ schema })` — Rust + JS. The reconciler diffs the declarative schema against the live `tauri::menu::Menu` and applies minimal mutations (`set_text`, `set_enabled`, `set_checked`, `insert_at`, `remove`). Builds the menu on first call.

## Steps

1. **Models**
   `src/models.rs`:
   ```rust
   #[derive(Debug, Clone, Serialize, Deserialize)]
   pub struct MenuSchema { pub items: Vec<MenuItemNode> }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(tag = "type", rename_all = "kebab-case")]
   pub enum MenuItemNode {
       Submenu(SubmenuNode),
       Item(ItemNode),
       Check(CheckItemNode),
       Predefined(PredefinedItemNode),
       Separator,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   pub struct SubmenuNode {
       pub id: String, pub label: String, pub enabled: Option<bool>,
       pub items: Vec<MenuItemNode>,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   pub struct ItemNode {
       pub id: String, pub label: String,
       pub enabled: Option<bool>,
       pub accelerator: Option<String>,
       pub icon_name: Option<String>,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   pub struct CheckItemNode {
       pub id: String, pub label: String,
       pub checked: Option<bool>, pub enabled: Option<bool>,
       pub accelerator: Option<String>,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   pub struct PredefinedItemNode { pub kind: PredefinedKind }

   #[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
   #[serde(rename_all = "camelCase")]
   pub enum PredefinedKind {
       Separator, Copy, Cut, Paste, SelectAll, Undo, Redo,
       Minimize, Maximize, Fullscreen, Hide, HideOthers, ShowAll,
       CloseWindow, Quit, About, Services, Help,
   }
   ```

2. **Reconciler**
   `src/menu/reconciler.rs`:
   ```rust
   use tauri::{
       menu::{Menu, MenuBuilder, MenuItem, Submenu, SubmenuBuilder, CheckMenuItem, PredefinedMenuItem, MenuId},
       AppHandle, Manager, Runtime,
   };

   pub fn apply<R: Runtime>(app: &AppHandle<R>, schema: &MenuSchema) -> Result<()> {
       validate_unique_ids(schema)?;
       match app.menu() {
           None => build_fresh(app, schema),
           Some(existing) => diff_and_mutate(app, &existing, schema),
       }
   }

   fn build_fresh<R: Runtime>(app: &AppHandle<R>, schema: &MenuSchema) -> Result<()> {
       let mut builder = MenuBuilder::new(app);
       for node in &schema.items {
           builder = append_node(app, builder, node)?;
       }
       let menu = builder.build()?;
       app.set_menu(menu)?;
       Ok(())
   }

   fn append_node<R: Runtime>(app: &AppHandle<R>, mut b: MenuBuilder<R>, node: &MenuItemNode) -> Result<MenuBuilder<R>> {
       match node {
           MenuItemNode::Submenu(s) => {
               let mut sub = SubmenuBuilder::new(app, &s.label).id(MenuId::new(&s.id));
               for child in &s.items { sub = append_to_submenu(app, sub, child)?; }
               b = b.item(&sub.build()?);
           }
           MenuItemNode::Item(i)  => b = b.item(&MenuItem::with_id(app, &i.id, &i.label, i.enabled.unwrap_or(true), i.accelerator.as_deref())?),
           MenuItemNode::Check(c) => b = b.item(&CheckMenuItem::with_id(app, &c.id, &c.label, c.enabled.unwrap_or(true), c.checked.unwrap_or(false), c.accelerator.as_deref())?),
           MenuItemNode::Predefined(p) => b = b.item(&map_predefined(app, p.kind)?),
           MenuItemNode::Separator => b = b.separator(),
       }
       Ok(b)
   }

   fn diff_and_mutate<R: Runtime>(app: &AppHandle<R>, existing: &Menu<R>, schema: &MenuSchema) -> Result<()> {
       // Walk both trees.
       // Match nodes by id (or by predefined-kind for predefined items).
       // For each existing item not in schema: remove.
       // For each schema item not in existing: insert at correct position.
       // For each in both: update text/enabled/checked/accelerator if changed.
       // Recurse into submenus.
       todo!() // implementation per design doc
   }
   ```

   The diff is *position-stable*: matching by `id`, with reordering producing remove+insert pairs. See [07-menu-and-tray.md § Why a reconciler](../design/07-menu-and-tray.md#why-a-reconciler-not-just-setmenunewmenu).

3. **Predefined item mapping**
   ```rust
   fn map_predefined<R: Runtime>(app: &AppHandle<R>, kind: PredefinedKind) -> Result<PredefinedMenuItem<R>> {
       use PredefinedKind::*;
       Ok(match kind {
           Separator   => PredefinedMenuItem::separator(app)?,
           Copy        => PredefinedMenuItem::copy(app, None)?,
           Cut         => PredefinedMenuItem::cut(app, None)?,
           Paste       => PredefinedMenuItem::paste(app, None)?,
           SelectAll   => PredefinedMenuItem::select_all(app, None)?,
           Undo        => PredefinedMenuItem::undo(app, None)?,
           Redo        => PredefinedMenuItem::redo(app, None)?,
           Minimize    => PredefinedMenuItem::minimize(app, None)?,
           Maximize    => PredefinedMenuItem::maximize(app, None)?,
           Fullscreen  => PredefinedMenuItem::fullscreen(app, None)?,
           Hide        => PredefinedMenuItem::hide(app, None)?,
           HideOthers  => PredefinedMenuItem::hide_others(app, None)?,
           ShowAll     => PredefinedMenuItem::show_all(app, None)?,
           CloseWindow => PredefinedMenuItem::close_window(app, None)?,
           Quit        => PredefinedMenuItem::quit(app, None)?,
           About       => PredefinedMenuItem::about(app, None, None)?,
           Services    => PredefinedMenuItem::services(app, None)?,
           Help        => return Err(PluginError::Unsupported("PredefinedKind::Help isn't a Tauri predefined; use a regular Item")),
       })
   }
   ```

   For Windows / Linux, certain macOS-only predefined items (`Hide`, `HideOthers`, `ShowAll`, `Services`, `About`) are filtered by the reconciler (skipped as no-op). Document in the schema TS type.

4. **Menu event forwarding**
   `desktop::init` registers `app.on_menu_event(|event| { app.emit("native-ui://menu-action", { id: event.id().0.clone(), checked: ... }); })`. Filter out predefined-item IDs (Tauri auto-generates these); only emit for `id`s present in the consumer's schema.

5. **Tauri command**
   ```rust
   #[tauri::command]
   pub async fn menu_apply_declarative<R: Runtime>(
       app: AppHandle<R>,
       schema: MenuSchema,
   ) -> Result<()> {
       menu::apply(&app, &schema)?;
       app.emit("native-ui://chrome-changed", ())?;
       Ok(())
   }
   ```

6. **Permissions**
   `permissions/menu.toml`:
   ```toml
   [[permission]]
   identifier = "allow-menu-readonly"
   description = "Listen to native-ui://menu-action events. No menu mutation."
   commands.allow = []

   [[permission]]
   identifier = "allow-menu-mutate"
   description = "Mutate the application menu via menu_apply_declarative."
   commands.allow = ["menu_apply_declarative"]
   ```

7. **JS binding**
   `packages/tauri-bindings/src/menu.ts`:
   ```ts
   export type MenuSchema = { items: MenuItemNode[] };
   // ... full type per design doc
   export function menuApplyDeclarative(schema: MenuSchema): Promise<void> {
     return invoke<void>("plugin:native-ui|menu_apply_declarative", { schema });
   }
   ```

   Plus `onMenuAction(handler)` event helper.

8. **React adapter — `useMenu(schema)` hook**
   `packages/react/src/hooks/use-menu.ts`:
   ```tsx
   export function useMenu(schema: MenuSchema | null) {
     useEffect(() => {
       if (!schema) return;
       menuApplyDeclarative(schema).catch(console.error);
     }, [JSON.stringify(schema)]); // schema-identity dependency
   }
   ```

   Schema is also stored in a React context (`MenuSchemaContext`) so `<MenuBar>` ([task 16](./16-custom-chrome-menubar.md)) can render it for custom chrome.

9. **Tests**
   - Rust unit tests for `validate_unique_ids` and the diff algorithm with synthetic `Menu` trees (build → mutate → assert minimum operations performed).
   - JS tests for type validity (with mocked `invoke`).
   - Criterion bench `menu_reconcile_50_items` per [12-testing.md § benchmarks](../design/12-testing.md#rust-benchmarks).

## Acceptance criteria

- [ ] `menu_apply_declarative` builds a fresh menu on first call and applies as app menu.
- [ ] Subsequent calls with a changed `label` only call `set_text` (no full rebuild).
- [ ] Reordering items by id results in `remove` + `insert_at`.
- [ ] Removing an item from the schema removes it from the live menu.
- [ ] Adding an item to the schema inserts it at the right position.
- [ ] `native-ui://menu-action` fires with `{ id, checked? }` when a leaf item is invoked.
- [ ] Duplicate IDs in the schema return `PluginError::InvalidArgument`.
- [ ] On Windows, macOS-only predefined items (`HideOthers`, `Services`, etc.) are no-ops.
- [ ] Criterion bench `menu_reconcile_50_items` runs under 2ms (Rust side; total roundtrip target 16ms with IPC).
- [ ] `permissions/menu.toml` has both `allow-menu-readonly` and `allow-menu-mutate`.

## Out of scope

- Custom-chrome HTML menu bar — [task 16](./16-custom-chrome-menubar.md).
- Native context-menu popup — consumers use `@tauri-apps/api/menu` directly per [07-menu-and-tray.md § Why this exists](../design/07-menu-and-tray.md#why-this-exists-at-all).
- Icons in menu items — defer to [task 18](./18-icons-package.md) for icon resolution; this task wires the schema field through but renders empty icons until task 18 lands.
- Auto-mapping `accelerator: 'auto'` (Cmd↔Ctrl) — defer to v1.

## Notes

- Tauri's `Menu`, `Submenu`, `MenuItem`, etc. all live behind `app.menu()` / `app.set_menu()`. The reconciler must be aware that `Menu` mutation methods are async (each `set_text` is an IPC call). Batch where possible.
- The reconciler is the [primary plugin value-add for menus](../design/07-menu-and-tray.md#why-this-exists-at-all). The naive alternative (full rebuild every apply) is what consumers would write themselves with `@tauri-apps/api/menu`; we win by keeping mutation under one frame.
