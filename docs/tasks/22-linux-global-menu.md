---
status: pending
phase: linux-v1.1
depends-on: ["04", "15", "16"]
implements:
  - ../design/05-platform-linux.md
  - ../design/07-menu-and-tray.md
---

# 22 — Linux global menu (dbusmenu registration)

## Goal

Implement full `com.canonical.dbusmenu` registration on Linux so that `menu.applyDeclarative(schema)` routes to the DE's global menu bar (KDE Global Menu plasmoid, XFCE + xfce4-appmenu-plugin, etc.) when `globalMenuAvailable = true`. After this task the declarative menu schema drives the OS-level menu bar on KDE with no developer branching required.

**Scope**: v1.1. MVP scaffolding (`global_menu_available()` detection, `globalMenuAvailable` in `platform.info()`, `<MenuBar>` null guard) is in [task 04](./04-platform-info.md) and [task 16](./16-custom-chrome-menubar.md). This task wires the real dbusmenu implementation.

## Steps

1. **`com.canonical.dbusmenu` service** (`src/platform/linux/dbusmenu.rs`)

   Implement the dbusmenu D-Bus interface using `zbus::interface` (already a transitive dep via `ashpd`):

   ```rust
   use zbus::{interface, object_server::SignalContext};

   pub struct DbusMenuService {
       schema: Arc<RwLock<MenuSchema>>,
       revision: AtomicU32,
   }

   #[interface(name = "com.canonical.dbusmenu")]
   impl DbusMenuService {
       async fn get_layout(
           &self,
           parent_id: i32,
           recursion_depth: i32,
           property_names: Vec<String>,
       ) -> (u32, (i32, HashMap<String, Value<'_>>, Vec<Value<'_>>)) {
           let schema = self.schema.read().await;
           let rev = self.revision.load(Ordering::Relaxed);
           let tree = build_layout_tree(&schema, parent_id, recursion_depth, &property_names);
           (rev, tree)
       }

       async fn get_group_properties(
           &self,
           ids: Vec<i32>,
           property_names: Vec<String>,
       ) -> Vec<(i32, HashMap<String, Value<'_>>)> {
           let schema = self.schema.read().await;
           ids.iter()
               .filter_map(|&id| find_node_by_dbus_id(&schema, id).map(|n| (id, node_properties(n, &property_names))))
               .collect()
       }

       async fn about_to_show(&self, id: i32) -> bool { false } // no pre-fetch needed

       async fn event(&self, id: i32, event_id: &str, _data: Value<'_>, _timestamp: u32) {
           if event_id == "clicked" {
               // forward as native-ui://menu-action
           }
       }

       async fn event_group(&self, events: Vec<(i32, String, Value<'_>, u32)>) -> Vec<i32> {
           for (id, event_id, data, ts) in events {
               self.event(id, &event_id, data, ts).await;
           }
           vec![]
       }

       #[zbus(signal)]
       async fn layout_updated(ctxt: &SignalContext<'_>, revision: u32, parent: i32) -> zbus::Result<()>;

       #[zbus(signal)]
       async fn items_properties_updated(
           ctxt: &SignalContext<'_>,
           updated_props: Vec<(i32, HashMap<String, Value<'_>>)>,
           removed_props: Vec<(i32, Vec<String>)>,
       ) -> zbus::Result<()>;
   }
   ```

2. **ID mapping** (`MenuSchema` uses string IDs; dbusmenu uses `i32`)

   Maintain a `BiMap<String, i32>` in `DbusMenuService`. Assign sequential positive `i32` IDs at registration; root node is always `0`. Stable across reconciler updates — IDs change only for newly inserted nodes.

3. **`MenuSchema` → dbusmenu layout tree**

   Per the [freedesktop dbusmenu spec](https://www.freedesktop.org/wiki/Specifications/dbusmenu-spec/), each node is `(id: i32, properties: a{sv}, children: av)`:

   | `MenuSchema` node | dbusmenu `type` property | key properties |
   |-------------------|--------------------------|----------------|
   | `SubmenuNode` | `"standard"` | `"label"`, `"enabled"`, `"children-display": "submenu"` |
   | `ItemNode` | `"standard"` | `"label"`, `"enabled"`, `"shortcut"` (from `accelerator`) |
   | `CheckItemNode` | `"standard"` | `"label"`, `"enabled"`, `"toggle-type": "checkmark"`, `"toggle-state"` |
   | `SeparatorNode` | `"separator"` | — |
   | `PredefinedItemNode` | filtered per OS | map to closest standard item or omit |

4. **Registrar call** (`src/platform/linux.rs`)

   After exporting the service, call `com.canonical.AppMenu.Registrar.RegisterWindow`:

   ```rust
   pub async fn register_window_menu(conn: &Connection, xid: u32, window_id: usize) -> zbus::Result<()> {
       let menu_path = format!("/com/binbuf/native_ui/menu/{}", window_id);
       conn.object_server()
           .at(&*menu_path, DbusMenuService::new())
           .await?;
       let proxy = fdo::DBusProxy::new(conn).await?;
       proxy
           .call_method(
               "com.canonical.AppMenu.Registrar",
               "/com/canonical/AppMenu/Registrar",
               Some("com.canonical.AppMenu.Registrar"),
               "RegisterWindow",
               &(xid as u32, ObjectPath::try_from(menu_path)?),
           )
           .await?;
       Ok(())
   }
   ```

   XID retrieval: Tauri's `WebviewWindow` does not directly expose the X11 XID; read it from `gtk_widget_get_window()` → `GdkX11Window::get_xid()` via the `gdk` crate (already a transitive dep through `tao`). Gate behind `#[cfg(all(target_os = "linux", feature = "x11"))]`.

5. **Reconciler integration**

   When the reconciler runs `menu.applyDeclarative(schema)` on Linux and `global_menu_available() = true`:
   - Update the `RwLock<MenuSchema>` in `DbusMenuService`.
   - Increment `revision`.
   - Emit `LayoutUpdated(revision, 0)` on the DBus object.
   - For property-only changes (label, enabled, checked), emit `ItemsPropertiesUpdated` instead (cheaper).

6. **Tauri command hook**

   Extend `menu_apply_declarative` command (from [task 15](./15-menu-reconciler.md)):

   ```rust
   #[cfg(target_os = "linux")]
   if platform::linux::global_menu_available() {
       platform::linux::menu_apply_dbusmenu(&app, &schema).await?;
       return Ok(());
   }
   // macOS / Windows / Linux-without-global-menu: existing reconciler path
   menu::apply(&app, &schema)?;
   ```

7. **Wayland-native KDE (v1.2 placeholder)**

   Add a `tracing::warn!` when `WAYLAND_DISPLAY` is set and `DISPLAY` is not, explaining that Wayland-native KDE Global Menu registration is deferred to v1.2. Fall back to HTML `<MenuBar>` in this case.

8. **Tests**

   - Integration test with a mock `com.canonical.AppMenu.Registrar` service (spin up a `zbus` test server) — verify `RegisterWindow` is called with the correct XID and path.
   - Unit test for ID mapping stability across schema mutations (add, remove, reorder — existing IDs must not change).
   - Unit test for layout tree serialization: `SubmenuNode` with two children produces the correct `(id, properties, children)` triple.
   - Confirm `native-ui://menu-action` fires with correct `{ id }` when `EventGroup` is called with a leaf item's dbusmenu ID.

## Acceptance criteria

- [ ] On KDE with Global Menu plasmoid enabled, `menu.applyDeclarative(schema)` causes the schema to appear in the KDE global menu bar.
- [ ] `native-ui://menu-action` fires with the correct `{ id }` when a global menu item is activated.
- [ ] Subsequent `menu.applyDeclarative` calls with label changes emit `ItemsPropertiesUpdated`, not a full `LayoutUpdated`.
- [ ] Adding or removing items emits `LayoutUpdated` with the updated revision.
- [ ] Existing integer IDs are stable across schema mutations that don't touch those nodes.
- [ ] On GNOME (no Registrar), falls through to HTML `<MenuBar>` path as before.
- [ ] On Wayland-native KDE (no `DISPLAY`), emits `tracing::warn!` and falls back to HTML `<MenuBar>`.
- [ ] `cargo test --workspace` passes on a Linux runner (mock Registrar).
- [ ] No regression on Windows or macOS (all Linux code behind `#[cfg(target_os = "linux")]`).

## Out of scope

- Wayland-native KDE (`org.kde.KWin.PlasmaShell` surface registration) — v1.2.
- GNOME extensions that add a global menu — no standard protocol; left to best-effort.
- Icon rendering in global menu items — dbusmenu `icon-data` property; v1.x after icon package ([task 18](./18-icons-package.md)) settles.

## Notes

- `zbus` is already in the dependency tree via `ashpd`. No new crates needed beyond potentially `bimap` (BSD-2) for the ID mapping.
- The dbusmenu spec integer root ID is always `0`. The spec allows `parent_id = 0` in `GetLayout` to request the full tree.
- Test infrastructure: `zbus::ConnectionBuilder::session()` supports in-process mock services — no real KDE session required for unit tests.
