// SPDX-License-Identifier: MIT OR Apache-2.0

//! Linux platform implementation.
//!
//! Future home of: ashpd portal listeners (color-scheme, accent, contrast,
//! reduced-motion), GTK header-bar opt-out signaling. See
//! `docs/design/05-platform-linux.md`.
//!
//! Currently implements:
//! - `platform_info`, `detect_de`,
//! - `global_menu_available` (DBus probe of `com.canonical.AppMenu.Registrar`,
//!   cached in a `OnceLock`),
//! - `menu_apply_dbusmenu` — registers the application's menu schema with the
//!   DE's global menu host via the freedesktop dbusmenu protocol. See
//!   [`dbusmenu`] and
//!   [task 22](../../../../docs/tasks/22-linux-global-menu.md).

pub mod dbusmenu;

use crate::models::{
    AccentColor, AppliedKind, BackdropApplied, BackdropOptions, ColorScheme, Contrast,
    DesktopEnvironment, MenuSchema, OperatingSystem, PlatformInfo, ThemeSnapshot,
    TitleBarApplied, TitleBarOptions, TitleBarStyle,
};
use crate::{error::PluginError, Result};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime};

pub fn init() {}

/// Apply a title-bar configuration. On Linux this is a no-op for MVP — the
/// design intentionally defers any GTK header-bar opt-out work; consumers
/// running custom chrome rely on `decorations: false` in `tauri.conf.json`
/// and the WM-side CSD negotiation. Returns a faithful echo so the JS
/// adapter has a stable contract.
///
/// `_scheme` is unused on Linux — titlebar theming is owned by the WM /
/// CSD-aware client toolkit. We accept it to keep the cross-platform
/// dispatcher signature uniform.
pub fn apply_titlebar<R: Runtime>(
    _window: &tauri::WebviewWindow<R>,
    opts: &TitleBarOptions,
    _scheme: ColorScheme,
) -> Result<TitleBarApplied> {
    if matches!(
        opts.style,
        TitleBarStyle::Overlay | TitleBarStyle::Transparent
    ) {
        // Custom-chrome on Linux is best-effort until v1.1: GTK header-bar
        // opt-out via `gtk_window.set_titlebar(None)` and the per-DE CSD
        // negotiation matrix are out of MVP scope. See
        // `docs/tasks/10-titlebar-windows.md` step 5 and
        // `docs/design/05-platform-linux.md`.
        tracing::warn!(
            target: "tauri-plugin-native-ui",
            de = ?detect_de(),
            "chrome.applyTitleBar style={:?} on Linux is a no-op until v1.1; \
             relying on `decorations: false` + WM CSD negotiation",
            opts.style
        );
    }
    Ok(TitleBarApplied {
        style: opts.style,
        inset: opts.inset,
        transparent: opts.transparent.unwrap_or(false),
    })
}

/// Apply a backdrop. On Linux this is a hard no-op for MVP — `window-vibrancy`
/// is documented as Unsupported on Linux, and KDE blur via the
/// `KWin::BlurEffect` X11 atom is a v1.x consideration (see
/// `docs/design/05-platform-linux.md#translucency-skip-linux`).
///
/// We echo the requested `r#type` so a single subscriber on
/// `native-ui://chrome-changed` can disambiguate without holding extra state.
/// `_safe_mode` is accepted to keep the cross-platform dispatcher signature
/// uniform.
pub fn apply_backdrop<R: Runtime>(
    _window: &tauri::WebviewWindow<R>,
    opts: &BackdropOptions,
    _safe_mode: bool,
) -> Result<BackdropApplied> {
    Ok(BackdropApplied {
        r#type: opts.r#type,
        applied: AppliedKind::Noop,
    })
}

/// Wire up a long-lived listener for the `org.freedesktop.appearance`
/// portal namespace via `ashpd::desktop::settings::Settings::receive_setting_changed`.
///
/// Failure is graceful: if the portal is unavailable (Flatpak without
/// permission, headless CI, broker not running) the spawned task logs a
/// `tracing::warn!` and exits — `subscribe` itself still returns `Ok`,
/// matching the acceptance criterion in
/// `docs/tasks/06-signal-subscriptions.md`:
///
/// > On Linux, the subscription gracefully no-ops if the portal is
/// > unavailable (returns `Ok(())` and logs `tracing::warn!`).
pub fn subscribe<R: Runtime>(
    app: AppHandle<R>,
) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let initial = theme_snapshot();
    let state = Arc::new(Mutex::new(super::subscription::State::new(initial)));

    tauri::async_runtime::spawn(async move {
        if let Err(err) = run_appearance_listener(app, state).await {
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "appearance portal subscription exited: {err}; \
                 theme/accent/contrast events will not fire"
            );
        }
    });

    Ok(())
}

/// Connect to the Settings portal and pump its `SettingChanged` stream
/// until the broker drops it. Each event re-reads the full snapshot and
/// hands it to [`super::subscription::emit_diff`] for de-duplication.
///
/// We re-read the *full* snapshot on every change rather than parsing the
/// per-event variant, because:
///   1. Portal versions vary in which keys they emit (GNOME 47 added
///      `accent-color`; older versions only emit `color-scheme` /
///      `contrast`).
///   2. The diff helper already drops no-op events, so the extra DBus
///      round-trip on a change-of-an-unrelated-key is acceptable.
async fn run_appearance_listener<R: Runtime>(
    app: AppHandle<R>,
    state: Arc<Mutex<super::subscription::State>>,
) -> Result<(), ashpd::Error> {
    use ashpd::desktop::settings::Settings;
    use futures_util::StreamExt;

    // `settings` owns the underlying zbus proxy that the stream borrows
    // from — we must keep it bound for the whole task lifetime, so the
    // `_settings` binding (not `_`) is intentional.
    let settings = Settings::new().await?;
    let stream = settings.receive_setting_changed().await?;
    // `receive_setting_changed` returns `impl Stream` (no `Unpin` bound),
    // so `.next()` requires pinning. `Box::pin` parks the stream on the
    // heap and gives us the `Pin<Box<_>>` we need.
    let mut stream = Box::pin(stream);

    while let Some(event) = stream.next().await {
        if event.namespace() == "org.freedesktop.appearance" {
            match event.key() {
                "color-scheme" | "accent-color" | "contrast" => {
                    let next = theme_snapshot();
                    super::subscription::emit_diff(&app, &state, next);
                }
                _ => {}
            }
        }
    }

    // Hold `settings` alive until the stream drains. This is unreachable
    // in steady-state operation (the broker keeps the stream open for the
    // app's lifetime), but it pins the lifetime contract explicitly for
    // future readers.
    drop(settings);
    Ok(())
}

/// Build a [`PlatformInfo`] for the running Linux host.
///
/// `global_menu_available` is the cached result of a 200 ms DBus probe — see
/// [`global_menu_available`].
pub fn platform_info() -> PlatformInfo {
    let de = detect_de();
    PlatformInfo {
        os: OperatingSystem::Linux,
        version: lsb_release(),
        de: Some(de),
        global_menu_available: Some(global_menu_available()),
        is_app_store_build: false,
        // window-vibrancy is explicitly Unsupported on Linux. See
        // docs/design/05-platform-linux.md#translucency-skip-linux.
        supports_mica: false,
        supports_acrylic: false,
        supports_liquid_glass: false,
        supports_vibrancy: false,
        has_native_decorations: true,
    }
}

/// Map `XDG_CURRENT_DESKTOP` to a [`DesktopEnvironment`]. Multiple
/// colon-separated values are supported (per the XDG spec); the *primary*
/// (first) is used. See `docs/design/05-platform-linux.md#de-detection`.
pub fn detect_de() -> DesktopEnvironment {
    let xdg = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    let primary = xdg
        .split(':')
        .next()
        .unwrap_or("")
        .to_ascii_uppercase();
    match primary.as_str() {
        "GNOME" | "GNOME-FLASHBACK" | "UBUNTU" => DesktopEnvironment::Gnome,
        "PANTHEON" => DesktopEnvironment::Pantheon,
        "X-CINNAMON" | "CINNAMON" => DesktopEnvironment::Cinnamon,
        "BUDGIE" => DesktopEnvironment::Budgie,
        "MATE" => DesktopEnvironment::Mate,
        "XFCE" => DesktopEnvironment::Xfce,
        "KDE" => DesktopEnvironment::KdePlasma,
        "HYPRLAND" => DesktopEnvironment::Hyprland,
        "SWAY" => DesktopEnvironment::Sway,
        _ => DesktopEnvironment::Other,
    }
}

/// Read `PRETTY_NAME` from `/etc/os-release` for a human-readable distro
/// string. Falls back to `"linux"` if the file is missing or malformed
/// (some minimal containers / chroots).
fn lsb_release() -> String {
    let Ok(contents) = std::fs::read_to_string("/etc/os-release") else {
        return "linux".to_string();
    };
    for line in contents.lines() {
        if let Some(rest) = line.strip_prefix("PRETTY_NAME=") {
            // Strip surrounding double-quotes if present.
            let trimmed = rest.trim().trim_matches('"');
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    "linux".to_string()
}

/// Whether a global-menu DBus host (`com.canonical.AppMenu.Registrar`) is
/// listening on the session bus.
///
/// Probed once at first call via a 200 ms `NameHasOwner` query and cached in
/// a [`OnceLock`]; any DBus error / timeout is treated as `false`. This is
/// the source of truth for the routing table in
/// `docs/design/05-platform-linux.md#routing-zero-developer-branching-required`.
pub fn global_menu_available() -> bool {
    static CACHE: OnceLock<bool> = OnceLock::new();
    *CACHE.get_or_init(|| {
        // Tauri's async runtime is tokio; `block_on` here is safe at plugin
        // init time (before any async tasks have spawned).
        tauri::async_runtime::block_on(async {
            match tokio::time::timeout(Duration::from_millis(200), probe_registrar()).await {
                Ok(Ok(present)) => present,
                _ => false,
            }
        })
    })
}

/// Read the current desktop theme via the `org.freedesktop.appearance`
/// portal namespace.
///
/// Per `docs/design/05-platform-linux.md#mvp-scope-on-linux`, the MVP scope
/// for Linux is "scaffolding only" — full subscription wiring lands with
/// task 06. This snapshot tries the portal once and returns the
/// cross-platform default (Adwaita blue, light, standard contrast, motion
/// enabled) on any failure: missing portal, GNOME < 47 (no `accent-color`),
/// Flatpak with the portal not granted, etc.
///
/// Wrapping `ashpd` in a 250 ms `block_on` keeps `theme_get` synchronous
/// from the consumer's view; if the broker is wedged the timeout fires and
/// we return defaults rather than block IPC indefinitely.
pub fn theme_snapshot() -> ThemeSnapshot {
    let result = tauri::async_runtime::block_on(async {
        match tokio::time::timeout(Duration::from_millis(250), read_appearance()).await {
            Ok(Ok(snapshot)) => Some(snapshot),
            Ok(Err(err)) => {
                tracing::debug!(
                    target: "tauri-plugin-native-ui",
                    "theme_snapshot: appearance portal unavailable: {err}"
                );
                None
            }
            Err(_) => {
                tracing::warn!(
                    target: "tauri-plugin-native-ui",
                    "theme_snapshot: appearance portal timed out after 250ms"
                );
                None
            }
        }
    });
    result.unwrap_or_else(super::default_snapshot)
}

/// Async portal reader. Returns the full snapshot on success; any read that
/// fails individually is downgraded to its default value (e.g. GNOME < 47
/// where `accent-color` returns `Method` falls back to Adwaita blue).
async fn read_appearance() -> Result<ThemeSnapshot, ashpd::Error> {
    use ashpd::desktop::settings::Settings;
    let settings = Settings::new().await?;
    let mut snapshot = super::default_snapshot();

    if let Ok(scheme) = settings
        .read::<u32>("org.freedesktop.appearance", "color-scheme")
        .await
    {
        // 0 = no preference, 1 = prefer dark, 2 = prefer light.
        snapshot.scheme = match scheme {
            1 => ColorScheme::Dark,
            _ => ColorScheme::Light,
        };
    }

    if let Ok((r, g, b)) = settings
        .read::<(f64, f64, f64)>("org.freedesktop.appearance", "accent-color")
        .await
    {
        let to_u8 = |f: f64| (f.clamp(0.0, 1.0) * 255.0).round() as u8;
        snapshot.accent = AccentColor {
            rgba: [to_u8(r), to_u8(g), to_u8(b), 255],
            // The portal only exposes raw color, not the Adwaita name. The
            // 9-name palette mapping lives on the JS side in `@native-ui/tokens`.
            name: None,
        };
    }

    if let Ok(contrast) = settings
        .read::<u32>("org.freedesktop.appearance", "contrast")
        .await
    {
        // 0 = no preference, 1 = high.
        snapshot.contrast = match contrast {
            1 => Contrast::Increased,
            _ => Contrast::Standard,
        };
    }

    Ok(snapshot)
}

/// Issue `org.freedesktop.DBus.NameHasOwner("com.canonical.AppMenu.Registrar")`
/// against the session bus. Returns `Ok(true)` iff a process currently owns
/// the well-known name.
async fn probe_registrar() -> Result<bool, zbus::Error> {
    let conn = zbus::Connection::session().await?;
    let reply = conn
        .call_method(
            Some("org.freedesktop.DBus"),
            "/org/freedesktop/DBus",
            Some("org.freedesktop.DBus"),
            "NameHasOwner",
            &"com.canonical.AppMenu.Registrar",
        )
        .await?;
    let body = reply.body();
    Ok(body.deserialize::<bool>().unwrap_or(false))
}

/// Process-lifetime registry for the dbusmenu service. Owns the per-window
/// [`dbusmenu::DbusMenuService`] handle plus the resolved object path so
/// subsequent applies can update the schema in place and emit the
/// appropriate `LayoutUpdated` / `ItemsPropertiesUpdated` signal without
/// re-registering with the Registrar.
///
/// Stored on the Tauri app via `Manager::manage` from
/// [`menu_apply_dbusmenu`] (lazily — only created on the first call). Uses
/// `tokio::sync::Mutex` because the guard is held across the `register` /
/// `apply` await points; the regular `std::sync::Mutex` would block the
/// tokio worker.
#[derive(Default)]
pub(crate) struct DbusMenuRegistry {
    inner: tokio::sync::Mutex<Option<dbusmenu::Registration>>,
}

impl DbusMenuRegistry {
    pub(crate) fn new() -> Self {
        Self::default()
    }
}

/// Apply a [`MenuSchema`] via the freedesktop dbusmenu protocol.
///
/// Routing precondition: the caller (the `menu_apply_declarative` Tauri
/// command) checks [`global_menu_available`] and only invokes this helper
/// when the registrar is live. On Wayland-native KDE (no `DISPLAY`),
/// fallthrough to the HTML `<MenuBar>` path is the right choice — see the
/// `tracing::warn!` below and `docs/design/05-platform-linux.md#kde-wayland-xid-vs-surface-handle`.
///
/// First call: registers the `com.canonical.dbusmenu` service at
/// `/com/binbuf/native_ui/menu/{window_id}` and calls
/// `com.canonical.AppMenu.Registrar.RegisterWindow(xid, path)`.
///
/// Subsequent calls: stash the new schema in the live service, increment its
/// revision counter, and emit `LayoutUpdated` (for structural changes) or
/// `ItemsPropertiesUpdated` (for label / enabled / checked patches only).
///
/// Async because zbus's session-bus open and the Registrar call are both
/// awaitable; the Tauri command path already runs on a tokio worker so
/// awaiting is the natural fit and avoids a `block_on` re-entrancy
/// deadlock.
pub async fn menu_apply_dbusmenu<R: Runtime>(
    app: &AppHandle<R>,
    schema: &MenuSchema,
) -> Result<()> {
    crate::menu::reconciler::validate_unique_ids(schema)?;

    // Wayland-native KDE has no `DISPLAY` and would need the
    // `org.kde.KWin.PlasmaShell` surface-registration path that we have not
    // yet implemented (v1.2). Drop to the HTML `<MenuBar>` fallback by
    // returning a soft `Unsupported` — the caller treats this as "fall
    // through to the regular reconciler".
    if std::env::var_os("WAYLAND_DISPLAY").is_some()
        && std::env::var_os("DISPLAY").is_none()
    {
        tracing::warn!(
            target: "tauri-plugin-native-ui",
            "Wayland-native KDE Global Menu (PlasmaShell surface registration) \
             is deferred to v1.2; falling back to HTML <MenuBar>. See \
             docs/design/05-platform-linux.md#kde-wayland-xid-vs-surface-handle"
        );
        return Err(PluginError::Unsupported(
            "linux global menu: Wayland-native registration is v1.2 — fall back to HTML MenuBar",
        ));
    }

    // Lazily install the registry on the Tauri app. This is idempotent — if
    // another caller (a future per-window menu) already installed one we just
    // reuse it.
    if app.try_state::<DbusMenuRegistry>().is_none() {
        app.manage(DbusMenuRegistry::new());
    }
    let registry = app
        .try_state::<DbusMenuRegistry>()
        .ok_or_else(|| PluginError::Platform("dbusmenu registry missing".into()))?;

    let mut guard = registry.inner.lock().await;

    match guard.as_mut() {
        None => {
            // First apply for this app — open the session bus, build the
            // service, register with the AppMenu.Registrar.
            let xid = window_xid(app)?;
            let app_for_forwarder = app.clone();
            let forwarder: dbusmenu::ActionForwarder = Arc::new(move |id: &str| {
                use tauri::Emitter;
                let payload = serde_json::json!({ "id": id });
                if let Err(err) =
                    app_for_forwarder.emit("native-ui://menu-action", payload)
                {
                    tracing::warn!(
                        target: "tauri-plugin-native-ui",
                        "failed to emit native-ui://menu-action from dbusmenu \
                         click handler: {err}"
                    );
                }
            });
            let registration = dbusmenu::register_window_menu(xid, schema.clone(), forwarder)
                .await
                .map_err(|e| PluginError::Platform(format!("dbusmenu registration: {e}")))?;
            *guard = Some(registration);
        }
        Some(registration) => {
            // Re-apply: diff against the cached schema. If only properties
            // changed (label / enabled / checked / accelerator on existing
            // ids), emit `ItemsPropertiesUpdated` — much cheaper than the
            // full layout-tree refetch a `LayoutUpdated` triggers.
            registration
                .apply(schema.clone())
                .await
                .map_err(|e| PluginError::Platform(format!("dbusmenu apply: {e}")))?;
        }
    }

    Ok(())
}

/// Resolve the X11 XID of the application's main window via
/// [`raw_window_handle`]. Returns an error on Wayland-native sessions —
/// callers should have routed those to the HTML fallback before reaching
/// here, but defence-in-depth keeps a misrouted call from panicking.
fn window_xid<R: Runtime>(app: &AppHandle<R>) -> Result<u32> {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};

    // Match the convention used by the rest of the chrome surface: prefer
    // the `"main"` window when present, otherwise grab whatever window
    // exists. The dbusmenu protocol associates a menu with a single XID;
    // multi-window apps register each window separately (out of MVP scope).
    let window = app
        .get_webview_window("main")
        .or_else(|| app.webview_windows().into_values().next())
        .ok_or_else(|| PluginError::WindowNotFound("main".into()))?;

    let handle = window
        .window_handle()
        .map_err(|e| PluginError::Platform(format!("window_handle: {e}")))?;
    match handle.as_raw() {
        RawWindowHandle::Xlib(x) => Ok(x.window as u32),
        RawWindowHandle::Xcb(x) => Ok(x.window.get()),
        other => {
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "linux global menu: window handle is {other:?}; only Xlib/Xcb \
                 are supported until v1.2 — falling back to HTML <MenuBar>"
            );
            Err(PluginError::Unsupported(
                "linux global menu requires an X11 window handle; \
                 Wayland-native KDE registration is v1.2",
            ))
        }
    }
}
