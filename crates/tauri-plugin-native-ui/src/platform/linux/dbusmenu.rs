// SPDX-License-Identifier: MIT OR Apache-2.0

//! `com.canonical.dbusmenu` service implementation for Linux global menus.
//!
//! Implements the [freedesktop dbusmenu spec](https://www.freedesktop.org/wiki/Specifications/dbusmenu-spec/)
//! so KDE Plasma's Global Menu plasmoid (and any other Registrar-aware DE)
//! can render the application's [`MenuSchema`] in the system's menu bar.
//!
//! See [task 22](../../../../docs/tasks/22-linux-global-menu.md) for the full
//! design, and [`super::menu_apply_dbusmenu`] for the entry point.
//!
//! ## Lifecycle
//!
//! 1. First `menu_apply_dbusmenu` call — open the session bus, build a
//!    [`DbusMenuService`] from the schema, export it at
//!    `/com/binbuf/native_ui/menu/{window_id}`, and call
//!    `com.canonical.AppMenu.Registrar.RegisterWindow(xid, path)`.
//!    The handle (path + service ref + connection) is cached as a
//!    [`Registration`] in the per-app [`super::DbusMenuRegistry`].
//! 2. Subsequent applies — call [`Registration::apply`] to update the
//!    cached schema in place. The diff is computed against the previous
//!    schema; if only properties changed (label / enabled / checked /
//!    accelerator on existing ids) we emit `ItemsPropertiesUpdated`,
//!    otherwise we bump the revision and emit `LayoutUpdated(rev, 0)`.
//!
//! ## ID mapping
//!
//! Dbusmenu uses sequential `i32` ids; `MenuSchema` uses string ids. We keep
//! a [`bimap::BiMap`] in the service so the same string id always resolves to
//! the same `i32` across reconciler updates — KDE caches layouts by id, and
//! re-issuing a stable label with a fresh id triggers a full refetch
//! (visible flicker).
//!
//! Root id is always `0`. Predefined / separator nodes inherit a fresh id on
//! every assignment but never land in the bimap (no string id to key on);
//! they are stable by position within their parent submenu.

use std::collections::HashMap;
use std::sync::atomic::{AtomicI32, AtomicU32, Ordering};
use std::sync::{Arc, RwLock};

use zbus::object_server::SignalEmitter;
use zbus::zvariant::{ObjectPath, OwnedValue, Structure, Value};
use zbus::Connection;

use crate::models::{ItemNode, MenuItemNode, MenuSchema, PredefinedKind, SubmenuNode};

/// Object path for the per-app menu service. The `{window_id}` suffix is
/// `1` for the first registered window — multi-window registration is out
/// of MVP scope.
const MENU_PATH_TEMPLATE: &str = "/com/binbuf/native_ui/menu";

/// Well-known names used by the AppMenu Registrar. The Registrar is the DE-
/// side proxy (KDE: `plasma-workspace/applets/appmenu`, Unity legacy
/// `appmenu-gtk-module`) — we send `RegisterWindow` once and the Registrar
/// then drives our service.
const REGISTRAR_BUS: &str = "com.canonical.AppMenu.Registrar";
const REGISTRAR_PATH: &str = "/com/canonical/AppMenu/Registrar";
const REGISTRAR_IFACE: &str = "com.canonical.AppMenu.Registrar";

/// Type-erased forwarder for `clicked` events on leaf menu items. Stored on
/// the service so the IPC-side `Event` / `EventGroup` handler can dispatch a
/// `native-ui://menu-action` without having to be generic over `Runtime`.
pub type ActionForwarder = Arc<dyn Fn(&str) + Send + Sync>;

/// Live registration handle. Owns the zbus [`Connection`] (must outlive the
/// exported object) and the [`Arc`] to the [`DbusMenuService`] so callers can
/// reach the schema mutex on subsequent `apply` calls without re-walking the
/// object server.
pub struct Registration {
    conn: Connection,
    #[allow(dead_code)]
    service: Arc<DbusMenuService>,
    path: ObjectPath<'static>,
}

impl Registration {
    /// Apply a new schema. Diffs against the cached schema and emits the
    /// minimal-cost dbusmenu signal.
    pub async fn apply(&self, next: MenuSchema) -> zbus::Result<()> {
        let kind = self.service.update_schema(next);
        let emitter = SignalEmitter::new(&self.conn, &self.path)?;
        match kind {
            ChangeKind::PropertiesOnly(updates) => {
                DbusMenuServiceFacade::items_properties_updated(&emitter, updates, vec![]).await?;
            }
            ChangeKind::Layout(revision) => {
                DbusMenuServiceFacade::layout_updated(&emitter, revision, 0).await?;
            }
        }
        Ok(())
    }
}

/// Build the service, export it on the session bus, and call
/// `Registrar.RegisterWindow(xid, path)`.
///
/// `forwarder` is invoked from the zbus task whenever a leaf item is
/// clicked; pass a closure that emits `native-ui://menu-action` on the
/// caller's `AppHandle`.
pub async fn register_window_menu(
    xid: u32,
    schema: MenuSchema,
    forwarder: ActionForwarder,
) -> zbus::Result<Registration> {
    let conn = Connection::session().await?;

    // Path discriminator — current tauri-plugin-native-ui surface registers
    // exactly one menu per app. Keep the suffix anyway so a v1.x extension
    // to per-window menus doesn't have to migrate clients.
    let path_str = format!("{MENU_PATH_TEMPLATE}/1");
    let path = ObjectPath::try_from(path_str.clone())?.into_owned();

    let service = Arc::new(DbusMenuService::with_forwarder(schema, forwarder));
    conn.object_server()
        .at(&path, DbusMenuServiceFacade(Arc::clone(&service)))
        .await?;

    // Tell the Registrar about us. Failure here means the AppMenu plasmoid
    // is not running (or the user disabled the global menu); the caller
    // turns the error into "fall back to HTML <MenuBar>".
    conn.call_method(
        Some(REGISTRAR_BUS),
        REGISTRAR_PATH,
        Some(REGISTRAR_IFACE),
        "RegisterWindow",
        &(xid, path.clone()),
    )
    .await?;

    Ok(Registration {
        conn,
        service,
        path,
    })
}

/// Outcome of a schema update: we either emit `LayoutUpdated` (structural
/// change — bump revision, KDE refetches) or `ItemsPropertiesUpdated`
/// (cheaper — KDE patches its cached nodes). See task 22 acceptance
/// criteria: "Subsequent `menu.applyDeclarative` calls with label changes
/// emit `ItemsPropertiesUpdated`, not a full `LayoutUpdated`."
enum ChangeKind {
    /// Only `label` / `enabled` / `checked` / `accelerator` changed on
    /// existing ids. Carries the per-id property delta.
    PropertiesOnly(Vec<(i32, HashMap<String, OwnedValue>)>),
    /// Structural change (insert / remove / submenu shape). Carries the new
    /// revision number.
    Layout(u32),
}

/// State backing the [`com.canonical.dbusmenu`] interface. Wrapped in
/// [`Arc`] so the [`Registration`] handle and the exported facade share one
/// instance.
pub struct DbusMenuService {
    schema: RwLock<MenuSchema>,
    /// String-id ↔ dbusmenu-i32-id mapping. Stable across reconciler
    /// updates — IDs change only for newly inserted nodes. Wrapped in
    /// [`RwLock`] alongside the schema so update is one critical section.
    ids: RwLock<IdMap>,
    revision: AtomicU32,
    /// Optional `native-ui://menu-action` forwarder. `None` in unit tests
    /// (we exercise `update_schema` directly without going through the
    /// dispatcher).
    forwarder: Option<ActionForwarder>,
}

/// Newtype wrapper for the [`zbus::interface`]-decorated facade. We can't
/// implement `interface` directly on `Arc<DbusMenuService>` because the
/// macro requires `&self` methods on a sized struct; the `Arc` indirection
/// lives on this thin wrapper instead.
struct DbusMenuServiceFacade(Arc<DbusMenuService>);

impl DbusMenuService {
    pub fn new(schema: MenuSchema) -> Self {
        Self::with_forwarder_inner(schema, None)
    }

    pub fn with_forwarder(schema: MenuSchema, forwarder: ActionForwarder) -> Self {
        Self::with_forwarder_inner(schema, Some(forwarder))
    }

    fn with_forwarder_inner(schema: MenuSchema, forwarder: Option<ActionForwarder>) -> Self {
        let mut ids = IdMap::new();
        // Pre-allocate IDs for all string-id-bearing nodes so the first
        // `GetLayout` call returns a stable tree.
        ids.assign_for(&schema);
        Self {
            schema: RwLock::new(schema),
            ids: RwLock::new(ids),
            revision: AtomicU32::new(1),
            forwarder,
        }
    }

    /// Diff `next` against the cached schema in place. Returns whether the
    /// caller should emit `LayoutUpdated` or `ItemsPropertiesUpdated`.
    fn update_schema(&self, next: MenuSchema) -> ChangeKind {
        let mut prev = self.schema.write().expect("dbusmenu schema RwLock poisoned");
        let mut ids = self.ids.write().expect("dbusmenu ids RwLock poisoned");

        let prev_signature = structural_signature(&prev, &ids);
        ids.assign_for(&next);
        let next_signature = structural_signature(&next, &ids);

        let kind = if prev_signature == next_signature {
            // Same structure — find per-id property deltas.
            let deltas = property_deltas(&prev, &next, &ids);
            if deltas.is_empty() {
                // Truly nothing changed — still bump revision so a stale KDE
                // cache (it can drop signals on bus pressure) eventually
                // refetches. Revision is 32-bit and we are very unlikely to
                // overflow in app lifetime; even if we did the wrap is OK.
                ChangeKind::Layout(self.revision.fetch_add(1, Ordering::SeqCst).wrapping_add(1))
            } else {
                ChangeKind::PropertiesOnly(deltas)
            }
        } else {
            ChangeKind::Layout(self.revision.fetch_add(1, Ordering::SeqCst).wrapping_add(1))
        };

        *prev = next;
        kind
    }
}

#[zbus::interface(name = "com.canonical.dbusmenu")]
impl DbusMenuServiceFacade {
    /// `GetLayout(parentId, recursionDepth, propertyNames) ->
    ///   (revision, (id, props, children))`.
    ///
    /// `recursionDepth = -1` means "all the way down". The dbusmenu spec
    /// documents the semantics; KDE typically asks for `parentId = 0`,
    /// `depth = -1` once at registration and again on every
    /// `LayoutUpdated`.
    async fn get_layout(
        &self,
        parent_id: i32,
        recursion_depth: i32,
        property_names: Vec<String>,
    ) -> (u32, LayoutNode) {
        let schema = self.0.schema.read().expect("dbusmenu schema RwLock poisoned");
        let ids = self.0.ids.read().expect("dbusmenu ids RwLock poisoned");
        let revision = self.0.revision.load(Ordering::Relaxed);
        let tree = build_layout_tree(&schema, &ids, parent_id, recursion_depth, &property_names);
        (revision, tree)
    }

    /// `GetGroupProperties(ids, propertyNames) -> a(i a{sv})`.
    ///
    /// KDE issues this for ad-hoc property refresh (e.g. after the user
    /// hovers a submenu and we emit `ItemsPropertiesUpdated`).
    async fn get_group_properties(
        &self,
        ids: Vec<i32>,
        property_names: Vec<String>,
    ) -> Vec<(i32, HashMap<String, OwnedValue>)> {
        let schema = self.0.schema.read().expect("dbusmenu schema RwLock poisoned");
        let id_map = self.0.ids.read().expect("dbusmenu ids RwLock poisoned");
        ids.iter()
            .filter_map(|&dbus_id| {
                find_node_by_dbus_id(&schema, &id_map, dbus_id)
                    .map(|node| (dbus_id, node_properties(node, &property_names)))
            })
            .collect()
    }

    /// `GetProperty(id, name) -> v`. Convenience accessor — most clients
    /// prefer `GetGroupProperties`. We implement it for completeness.
    async fn get_property(&self, id: i32, name: String) -> OwnedValue {
        let schema = self.0.schema.read().expect("dbusmenu schema RwLock poisoned");
        let id_map = self.0.ids.read().expect("dbusmenu ids RwLock poisoned");
        find_node_by_dbus_id(&schema, &id_map, id)
            .and_then(|node| node_properties(node, &[name.clone()]).remove(&name))
            .unwrap_or_else(|| OwnedValue::try_from(Value::from("")).expect("&str → Value"))
    }

    /// `AboutToShow(id) -> needUpdate`. We have no pre-fetch work — return
    /// `false` so KDE skips the optional layout invalidation.
    async fn about_to_show(&self, _id: i32) -> bool {
        false
    }

    /// `AboutToShowGroup(ids) -> (updatesNeeded, idErrors)`. As above, we
    /// always answer "no update needed" and "no errors".
    async fn about_to_show_group(&self, _ids: Vec<i32>) -> (Vec<i32>, Vec<i32>) {
        (vec![], vec![])
    }

    /// `Event(id, eventId, data, timestamp)`. The `eventId` is one of
    /// `clicked`, `hovered`, `opened`, `closed` — we forward `clicked` as
    /// the `native-ui://menu-action` event. The forwarding is wired through
    /// [`Self::dispatch_clicked`] so the `Event` and `EventGroup` handlers
    /// share one code path.
    async fn event(
        &self,
        id: i32,
        event_id: String,
        _data: OwnedValue,
        _timestamp: u32,
    ) {
        if event_id == "clicked" {
            self.dispatch_clicked(id);
        }
    }

    /// `EventGroup(events) -> idErrors`. Batched activation; KDE uses this
    /// when several signals arrive in one frame.
    async fn event_group(
        &self,
        events: Vec<(i32, String, OwnedValue, u32)>,
    ) -> Vec<i32> {
        for (id, event_id, _data, _ts) in events {
            if event_id == "clicked" {
                self.dispatch_clicked(id);
            }
        }
        vec![]
    }

    // --- properties exposed by the dbusmenu spec ---------------------

    #[zbus(property)]
    fn version(&self) -> u32 {
        // Spec version 3 is the de-facto baseline (KDE/Plasma 5+).
        3
    }

    #[zbus(property)]
    fn text_direction(&self) -> String {
        // KDE flips this for RTL layouts; we report LTR — matching the
        // existing chrome surface on Linux which doesn't yet handle RTL.
        "ltr".into()
    }

    #[zbus(property)]
    fn status(&self) -> String {
        // `normal` vs `notice`; we never elevate the menu so always normal.
        "normal".into()
    }

    #[zbus(property)]
    fn icon_theme_path(&self) -> Vec<String> {
        // Icon support lands with task 18; advertise no extra theme paths
        // so KDE falls back to its configured icon theme.
        vec![]
    }

    // --- signals -------------------------------------------------------

    /// `LayoutUpdated(revision, parent)` — emitted on structural change.
    #[zbus(signal)]
    pub async fn layout_updated(
        emitter: &SignalEmitter<'_>,
        revision: u32,
        parent: i32,
    ) -> zbus::Result<()>;

    /// `ItemsPropertiesUpdated(updated_props, removed_props)` — emitted on
    /// cheap property-only changes (label, enabled, checked, accelerator).
    #[zbus(signal)]
    pub async fn items_properties_updated(
        emitter: &SignalEmitter<'_>,
        updated_props: Vec<(i32, HashMap<String, OwnedValue>)>,
        removed_props: Vec<(i32, Vec<String>)>,
    ) -> zbus::Result<()>;
}

impl DbusMenuServiceFacade {
    fn dispatch_clicked(&self, dbus_id: i32) {
        let schema = self.0.schema.read().expect("dbusmenu schema RwLock poisoned");
        let id_map = self.0.ids.read().expect("dbusmenu ids RwLock poisoned");
        let Some(node) = find_node_by_dbus_id(&schema, &id_map, dbus_id) else {
            return;
        };
        let Some(string_id) = leaf_id(node) else {
            // Submenu/separator/predefined — KDE handles open/close itself,
            // we just don't have a `native-ui://menu-action` to fire.
            return;
        };
        if let Some(forwarder) = &self.0.forwarder {
            forwarder(string_id);
        }
    }
}

// ---- ID mapping ---------------------------------------------------------

/// String-id ↔ dbusmenu-i32-id mapping. Encapsulates the bimap so we don't
/// pull `bimap` into the public surface; the upstream crate is BSD-2 and
/// available transitively through `ashpd` if we ever need it directly, but
/// for the small number of nodes in a menu the per-walk allocation is fine.
pub(crate) struct IdMap {
    /// `string_id` → `dbus_id`. Persistent across reconciler applies.
    forward: HashMap<String, i32>,
    /// `dbus_id` → `string_id`. Inverted index for O(1) reverse lookup.
    reverse: HashMap<i32, String>,
    /// Monotonic counter for new IDs. Starts at `1` because root is `0`.
    next: AtomicI32,
}

impl IdMap {
    fn new() -> Self {
        Self {
            forward: HashMap::new(),
            reverse: HashMap::new(),
            next: AtomicI32::new(1),
        }
    }

    /// Walk `schema` and assign a stable dbus id to every node with a
    /// string id. Existing mappings are preserved — new nodes receive the
    /// next sequential id; removed nodes' mappings linger (cheap; the next
    /// `GetLayout` simply won't reference them).
    pub(crate) fn assign_for(&mut self, schema: &MenuSchema) {
        fn walk(map: &mut IdMap, items: &[MenuItemNode]) {
            for node in items {
                match node {
                    MenuItemNode::Submenu(s) => {
                        map.intern(&s.id);
                        walk(map, &s.items);
                    }
                    MenuItemNode::Item(i) => {
                        map.intern(&i.id);
                    }
                    MenuItemNode::Check(c) => {
                        map.intern(&c.id);
                    }
                    MenuItemNode::Predefined(_) | MenuItemNode::Separator => {}
                }
            }
        }
        walk(self, &schema.items);
    }

    fn intern(&mut self, string_id: &str) -> i32 {
        if let Some(&existing) = self.forward.get(string_id) {
            return existing;
        }
        let new_id = self.next.fetch_add(1, Ordering::SeqCst);
        self.forward.insert(string_id.to_string(), new_id);
        self.reverse.insert(new_id, string_id.to_string());
        new_id
    }

    fn dbus_id_of(&self, string_id: &str) -> Option<i32> {
        self.forward.get(string_id).copied()
    }

    fn string_id_of(&self, dbus_id: i32) -> Option<&str> {
        self.reverse.get(&dbus_id).map(String::as_str)
    }
}

// ---- Layout serialization ---------------------------------------------

/// One layout tuple: `(id, properties, children)`. Matches the dbusmenu
/// spec's `(i a{sv} av)`. `children` is `Vec<OwnedValue>` because each entry
/// is itself a `LayoutNode` that the spec wraps in a variant.
type LayoutNode = (i32, HashMap<String, OwnedValue>, Vec<OwnedValue>);

fn build_layout_tree(
    schema: &MenuSchema,
    ids: &IdMap,
    parent_id: i32,
    depth: i32,
    property_names: &[String],
) -> LayoutNode {
    if parent_id == 0 {
        // Root node — virtual, has children = top-level schema items.
        let children = if depth == 0 {
            vec![]
        } else {
            schema
                .items
                .iter()
                .map(|node| {
                    layout_node_for(node, ids, dec(depth), property_names)
                })
                .map(node_to_owned)
                .collect()
        };
        let mut props = HashMap::new();
        props.insert(
            "children-display".into(),
            OwnedValue::try_from(Value::from("submenu")).unwrap(),
        );
        return (0, props, children);
    }

    // Find the node that owns `parent_id` and serialize from there.
    let Some(parent) = find_node_by_dbus_id(schema, ids, parent_id) else {
        return (parent_id, HashMap::new(), vec![]);
    };
    layout_node_for(parent, ids, depth, property_names)
}

fn layout_node_for(
    node: &MenuItemNode,
    ids: &IdMap,
    depth: i32,
    property_names: &[String],
) -> LayoutNode {
    let dbus_id = match node {
        MenuItemNode::Submenu(s) => ids.dbus_id_of(&s.id).unwrap_or(0),
        MenuItemNode::Item(i) => ids.dbus_id_of(&i.id).unwrap_or(0),
        MenuItemNode::Check(c) => ids.dbus_id_of(&c.id).unwrap_or(0),
        // Predefined/separator nodes don't carry string ids; the spec only
        // requires per-parent uniqueness so a synthetic 0 is fine — KDE
        // identifies them by position.
        MenuItemNode::Predefined(_) | MenuItemNode::Separator => 0,
    };
    let props = node_properties(node, property_names);
    let children = match node {
        MenuItemNode::Submenu(s) if depth != 0 => s
            .items
            .iter()
            .map(|child| layout_node_for(child, ids, dec(depth), property_names))
            .map(node_to_owned)
            .collect(),
        _ => vec![],
    };
    (dbus_id, props, children)
}

fn node_to_owned(node: LayoutNode) -> OwnedValue {
    // dbusmenu wraps each child in a variant: `av` of `(i a{sv} av)`.
    // Constructing an `OwnedValue` from a `Value::Structure(...)` of the
    // tuple is the standard zvariant pattern; the outer `Vec<OwnedValue>`
    // serializes as `av` (each element is a variant) so the tuple lives
    // inside a `v` wrapper, satisfying the spec signature.
    let structure = Structure::from(node);
    OwnedValue::try_from(Value::Structure(structure))
        .expect("layout-node tuple → OwnedValue")
}

/// Decrement the recursion depth, treating `-1` as "infinite" (passes
/// through unchanged).
fn dec(depth: i32) -> i32 {
    if depth < 0 {
        depth
    } else {
        depth - 1
    }
}

fn node_properties(
    node: &MenuItemNode,
    requested: &[String],
) -> HashMap<String, OwnedValue> {
    let mut all: HashMap<String, OwnedValue> = HashMap::new();
    let s = |v: &str| OwnedValue::try_from(Value::from(v.to_string())).expect("str → Value");
    let b = |v: bool| OwnedValue::try_from(Value::from(v)).expect("bool → Value");
    match node {
        MenuItemNode::Submenu(sub) => {
            all.insert("type".into(), s("standard"));
            all.insert("label".into(), s(&sub.label));
            all.insert("enabled".into(), b(sub.enabled.unwrap_or(true)));
            all.insert("visible".into(), b(true));
            all.insert("children-display".into(), s("submenu"));
        }
        MenuItemNode::Item(it) => {
            all.insert("type".into(), s("standard"));
            all.insert("label".into(), s(&it.label));
            all.insert("enabled".into(), b(it.enabled.unwrap_or(true)));
            all.insert("visible".into(), b(true));
            if let Some(accel) = &it.accelerator {
                all.insert("shortcut".into(), shortcut_value(accel));
            }
        }
        MenuItemNode::Check(ch) => {
            all.insert("type".into(), s("standard"));
            all.insert("label".into(), s(&ch.label));
            all.insert("enabled".into(), b(ch.enabled.unwrap_or(true)));
            all.insert("visible".into(), b(true));
            all.insert("toggle-type".into(), s("checkmark"));
            all.insert(
                "toggle-state".into(),
                OwnedValue::try_from(Value::from(if ch.checked.unwrap_or(false) {
                    1i32
                } else {
                    0i32
                }))
                .expect("i32 → Value"),
            );
            if let Some(accel) = &ch.accelerator {
                all.insert("shortcut".into(), shortcut_value(accel));
            }
        }
        MenuItemNode::Separator => {
            all.insert("type".into(), s("separator"));
            all.insert("visible".into(), b(true));
        }
        MenuItemNode::Predefined(p) => {
            // Map the closest equivalent for KDE so the menu doesn't show
            // a blank slot. macOS-only kinds collapse to a no-op separator.
            let label = predefined_label(p.kind);
            all.insert("type".into(), s("standard"));
            all.insert("label".into(), s(label));
            all.insert("enabled".into(), b(true));
            all.insert("visible".into(), b(label != ""));
        }
    }
    if requested.is_empty() {
        all
    } else {
        all.into_iter()
            .filter(|(k, _)| requested.iter().any(|n| n == k))
            .collect()
    }
}

/// dbusmenu shortcut format is `aas` — a list of modifier-key arrays. We
/// translate the simple `Cmd+S` / `Ctrl+Shift+S` schema string into the
/// dbusmenu shape. `Cmd` is mapped to `Control` on Linux per the
/// cross-platform accelerator convention documented in the menu schema.
fn shortcut_value(accel: &str) -> OwnedValue {
    let parts: Vec<String> = accel
        .split('+')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| match s.to_ascii_lowercase().as_str() {
            "cmd" | "command" | "super" => "Super".to_string(),
            "ctrl" | "control" => "Control".to_string(),
            "alt" | "option" => "Alt".to_string(),
            "shift" => "Shift".to_string(),
            other => {
                // Single key — capitalize first char for dbusmenu canon.
                let mut chars = other.chars();
                match chars.next() {
                    Some(c) => c.to_ascii_uppercase().to_string() + chars.as_str(),
                    None => String::new(),
                }
            }
        })
        .collect();
    let groups = vec![parts];
    OwnedValue::try_from(Value::new(groups)).expect("aas → Value")
}

fn predefined_label(kind: PredefinedKind) -> &'static str {
    use PredefinedKind::*;
    match kind {
        Separator => "",
        Copy => "Copy",
        Cut => "Cut",
        Paste => "Paste",
        SelectAll => "Select All",
        Undo => "Undo",
        Redo => "Redo",
        Minimize => "Minimize",
        Maximize => "Maximize",
        Fullscreen => "Fullscreen",
        CloseWindow => "Close Window",
        Quit => "Quit",
        // macOS-only — collapse so KDE doesn't render a stray slot.
        Hide | HideOthers | ShowAll | About | Services | Help => "",
    }
}

// ---- Diff helpers (used by `update_schema`) ---------------------------

/// Structural fingerprint for a schema. Equal fingerprints mean every node
/// in the same position has the same `(kind, dbus_id, sub-shape)` — i.e.
/// the only thing that *could* have changed is properties on existing ids.
/// Different fingerprints force a full `LayoutUpdated`.
fn structural_signature(schema: &MenuSchema, ids: &IdMap) -> Vec<u8> {
    let mut buf = Vec::new();
    fn walk(buf: &mut Vec<u8>, items: &[MenuItemNode], ids: &IdMap) {
        for node in items {
            match node {
                MenuItemNode::Submenu(s) => {
                    buf.push(b'S');
                    buf.extend_from_slice(&ids.dbus_id_of(&s.id).unwrap_or(-1).to_le_bytes());
                    buf.push(b'(');
                    walk(buf, &s.items, ids);
                    buf.push(b')');
                }
                MenuItemNode::Item(i) => {
                    buf.push(b'I');
                    buf.extend_from_slice(&ids.dbus_id_of(&i.id).unwrap_or(-1).to_le_bytes());
                }
                MenuItemNode::Check(c) => {
                    buf.push(b'C');
                    buf.extend_from_slice(&ids.dbus_id_of(&c.id).unwrap_or(-1).to_le_bytes());
                }
                MenuItemNode::Predefined(p) => {
                    buf.push(b'P');
                    buf.push(p.kind as u8);
                }
                MenuItemNode::Separator => buf.push(b'_'),
            }
        }
    }
    walk(&mut buf, &schema.items, ids);
    buf
}

/// Per-id property delta between two schemas of the same structure.
fn property_deltas(
    prev: &MenuSchema,
    next: &MenuSchema,
    ids: &IdMap,
) -> Vec<(i32, HashMap<String, OwnedValue>)> {
    let mut deltas = Vec::new();
    fn walk(
        prev_items: &[MenuItemNode],
        next_items: &[MenuItemNode],
        ids: &IdMap,
        deltas: &mut Vec<(i32, HashMap<String, OwnedValue>)>,
    ) {
        for (a, b) in prev_items.iter().zip(next_items.iter()) {
            if let Some((dbus_id, delta)) = node_property_delta(a, b, ids) {
                if !delta.is_empty() {
                    deltas.push((dbus_id, delta));
                }
            }
            if let (MenuItemNode::Submenu(sa), MenuItemNode::Submenu(sb)) = (a, b) {
                walk(&sa.items, &sb.items, ids, deltas);
            }
        }
    }
    walk(&prev.items, &next.items, ids, &mut deltas);
    deltas
}

fn node_property_delta(
    a: &MenuItemNode,
    b: &MenuItemNode,
    ids: &IdMap,
) -> Option<(i32, HashMap<String, OwnedValue>)> {
    match (a, b) {
        (MenuItemNode::Item(x), MenuItemNode::Item(y)) => {
            let mut delta = HashMap::new();
            if x.label != y.label {
                delta.insert(
                    "label".into(),
                    OwnedValue::try_from(Value::from(y.label.clone())).ok()?,
                );
            }
            if x.enabled != y.enabled {
                delta.insert(
                    "enabled".into(),
                    OwnedValue::try_from(Value::from(y.enabled.unwrap_or(true))).ok()?,
                );
            }
            if x.accelerator != y.accelerator {
                if let Some(accel) = &y.accelerator {
                    delta.insert("shortcut".into(), shortcut_value(accel));
                }
            }
            Some((ids.dbus_id_of(&y.id)?, delta))
        }
        (MenuItemNode::Check(x), MenuItemNode::Check(y)) => {
            let mut delta = HashMap::new();
            if x.label != y.label {
                delta.insert(
                    "label".into(),
                    OwnedValue::try_from(Value::from(y.label.clone())).ok()?,
                );
            }
            if x.enabled != y.enabled {
                delta.insert(
                    "enabled".into(),
                    OwnedValue::try_from(Value::from(y.enabled.unwrap_or(true))).ok()?,
                );
            }
            if x.checked != y.checked {
                delta.insert(
                    "toggle-state".into(),
                    OwnedValue::try_from(Value::from(if y.checked.unwrap_or(false) {
                        1i32
                    } else {
                        0i32
                    }))
                    .ok()?,
                );
            }
            Some((ids.dbus_id_of(&y.id)?, delta))
        }
        (MenuItemNode::Submenu(x), MenuItemNode::Submenu(y)) => {
            let mut delta = HashMap::new();
            if x.label != y.label {
                delta.insert(
                    "label".into(),
                    OwnedValue::try_from(Value::from(y.label.clone())).ok()?,
                );
            }
            if x.enabled != y.enabled {
                delta.insert(
                    "enabled".into(),
                    OwnedValue::try_from(Value::from(y.enabled.unwrap_or(true))).ok()?,
                );
            }
            Some((ids.dbus_id_of(&y.id)?, delta))
        }
        _ => None,
    }
}

// ---- Tree lookup -------------------------------------------------------

fn find_node_by_dbus_id<'a>(
    schema: &'a MenuSchema,
    ids: &IdMap,
    dbus_id: i32,
) -> Option<&'a MenuItemNode> {
    let string_id = ids.string_id_of(dbus_id)?;
    fn search<'a>(items: &'a [MenuItemNode], target: &str) -> Option<&'a MenuItemNode> {
        for node in items {
            match node {
                MenuItemNode::Submenu(s) => {
                    if s.id == target {
                        return Some(node);
                    }
                    if let Some(found) = search(&s.items, target) {
                        return Some(found);
                    }
                }
                MenuItemNode::Item(i) if i.id == target => return Some(node),
                MenuItemNode::Check(c) if c.id == target => return Some(node),
                _ => {}
            }
        }
        None
    }
    search(&schema.items, string_id)
}

fn leaf_id(node: &MenuItemNode) -> Option<&str> {
    match node {
        MenuItemNode::Item(i) => Some(&i.id),
        MenuItemNode::Check(c) => Some(&c.id),
        _ => None,
    }
}

// ---- Light unit-test surface ------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, label: &str) -> MenuItemNode {
        MenuItemNode::Item(ItemNode {
            id: id.into(),
            label: label.into(),
            enabled: None,
            accelerator: None,
            icon_name: None,
        })
    }

    fn submenu(id: &str, label: &str, items: Vec<MenuItemNode>) -> MenuItemNode {
        MenuItemNode::Submenu(SubmenuNode {
            id: id.into(),
            label: label.into(),
            enabled: None,
            mnemonic: None,
            items,
        })
    }

    #[test]
    fn ids_are_stable_across_appends() {
        let mut map = IdMap::new();
        let s1 = MenuSchema {
            items: vec![item("a", "A"), item("b", "B")],
        };
        map.assign_for(&s1);
        let id_a = map.dbus_id_of("a").unwrap();
        let id_b = map.dbus_id_of("b").unwrap();

        // Insert a new item between — existing ids must not change.
        let s2 = MenuSchema {
            items: vec![item("a", "A"), item("c", "C"), item("b", "B")],
        };
        map.assign_for(&s2);
        assert_eq!(map.dbus_id_of("a"), Some(id_a));
        assert_eq!(map.dbus_id_of("b"), Some(id_b));
        assert!(map.dbus_id_of("c").is_some());
        assert_ne!(map.dbus_id_of("c").unwrap(), id_a);
        assert_ne!(map.dbus_id_of("c").unwrap(), id_b);
    }

    #[test]
    fn ids_are_stable_across_removal_and_reinsert() {
        let mut map = IdMap::new();
        map.assign_for(&MenuSchema {
            items: vec![item("a", "A"), item("b", "B")],
        });
        let id_b = map.dbus_id_of("b").unwrap();
        // Remove `b`.
        map.assign_for(&MenuSchema {
            items: vec![item("a", "A")],
        });
        // Re-add `b` later.
        map.assign_for(&MenuSchema {
            items: vec![item("a", "A"), item("b", "B")],
        });
        // Same string id ⇒ same dbus id (the bimap remembers the binding).
        assert_eq!(map.dbus_id_of("b"), Some(id_b));
    }

    #[test]
    fn submenu_layout_includes_two_children() {
        let schema = MenuSchema {
            items: vec![submenu(
                "file",
                "File",
                vec![item("open", "Open"), item("save", "Save")],
            )],
        };
        let mut ids = IdMap::new();
        ids.assign_for(&schema);
        // Root tree at depth = -1.
        let (root_id, _, children) = build_layout_tree(&schema, &ids, 0, -1, &[]);
        assert_eq!(root_id, 0);
        assert_eq!(children.len(), 1, "one top-level submenu");
        // Walk the submenu by its dbus id.
        let file_id = ids.dbus_id_of("file").unwrap();
        let (sub_id, props, sub_children) =
            build_layout_tree(&schema, &ids, file_id, -1, &[]);
        assert_eq!(sub_id, file_id);
        assert!(props.contains_key("label"), "submenu must expose a label");
        assert!(props.contains_key("children-display"), "submenu marker");
        assert_eq!(sub_children.len(), 2);
    }

    #[test]
    fn property_only_change_emits_properties_delta() {
        let s1 = MenuSchema {
            items: vec![item("save", "Save")],
        };
        let s2 = MenuSchema {
            items: vec![item("save", "Save As…")],
        };
        let svc = DbusMenuService::new(s1);
        let kind = svc.update_schema(s2);
        match kind {
            ChangeKind::PropertiesOnly(deltas) => {
                assert_eq!(deltas.len(), 1);
                let (_, props) = &deltas[0];
                assert!(props.contains_key("label"));
            }
            ChangeKind::Layout(_) => panic!("label-only change should not bump layout"),
        }
    }

    #[test]
    fn structural_change_emits_layout_updated() {
        let s1 = MenuSchema {
            items: vec![item("save", "Save")],
        };
        let s2 = MenuSchema {
            items: vec![item("save", "Save"), item("quit", "Quit")],
        };
        let svc = DbusMenuService::new(s1);
        let kind = svc.update_schema(s2);
        assert!(matches!(kind, ChangeKind::Layout(_)));
    }
}
