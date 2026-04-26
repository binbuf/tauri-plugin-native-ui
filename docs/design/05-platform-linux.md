---
status: draft
---

# 05 — Platform: Linux

## Posture

**Linux is the hardest platform by far** and the most likely to consume disproportionate maintenance effort. We scope around its problems rather than try to solve them:

1. **Adwaita-first** as a design target. We mirror Adwaita 1.4+'s CSS variables (`--accent-bg-color`, `--window-bg-color`, etc.) and `mclellac/adwaita-web` is the prior art.
2. **GNOME / Pantheon / Cinnamon / Budgie** get the full custom-chrome experience (CSD-friendly DEs).
3. **KDE / Plasma** get SSD intact — we leave `decorations: true` because trying to redraw a fake KWin titlebar is the canonical failure mode (Vivaldi/Discord forums are full of complaints).
4. **XFCE / MATE / Hyprland / Sway** get "best-effort, defaults to Adwaita-light".
5. **MVP scope: scaffolding only.** Linux is fully implemented in v1.1. The Rust platform module compiles, panics if requested, and emits "linux: best-effort tier — see docs" warnings via `tracing::warn!`. The kitchen-sink runs on Linux (because Tauri does), but the chrome customization is a no-op.

## Versions targeted (v1.1, post-MVP)

| Distribution                   | Status            | Notes                                                          |
|--------------------------------|-------------------|----------------------------------------------------------------|
| Ubuntu 22.04 LTS               | minimum supported | Requires manual `webkit2gtk-4.1` (#11763); doc this clearly    |
| Ubuntu 24.04 LTS               | full              |                                                                |
| Fedora 40+                     | full              |                                                                |
| GNOME 46+                      | full Adwaita      |                                                                |
| Pantheon (elementary OS 8+)    | full Adwaita      |                                                                |
| KDE Plasma 6+                  | tolerated (SSD)   |                                                                |
| Other                          | best-effort       | Defaults to Adwaita-light, leaves SSD intact                   |

## WebKitGTK reality check

Tauri team's own assessment in Discussion #8524: *"webkitgtk getting worse/more unstable each release… i can't 100% recommend tauri (for Linux) as of now."*

Concrete WebKitGTK 4.1 constraints we design around:

- **CSS feature lag**: WebKitGTK 4.1 ≈ Safari 16.4 features. Fewer recent CSS features than WebView2 or modern WKWebView.
- **`backdrop-filter` rendering bugs**: WebKit #169988, #217476, #269953 produce artifacts on the very feature you'd use to simulate Mica/vibrancy. **Skip translucency on Linux entirely.**
- **WebRTC**: not available without custom webview builds (Discussion #8426). Document in any v1.0 mini-app that needs it.
- **Wayland fractional scaling**: 125% / 150% / 175% produces blurry text (KDE bug #446674, ArchWiki). **Don't use 1px hairline borders; use 1.5–2px or `box-shadow` outlines.**
- **System tray on Wayland flaky**: works in AppImage; Issue #14234 in dev mode and `.deb` builds. Recommend AppImage as the primary Linux distribution format.

## DE detection

We read `XDG_CURRENT_DESKTOP` (most reliable cross-distro) and map to a tier:

```rust
// src/platform/linux.rs (sketch)
pub enum DesktopEnvironment {
    Gnome,
    Pantheon,
    Cinnamon,
    Budgie,
    Mate,
    Xfce,
    KdePlasma,
    Hyprland,
    Sway,
    Other(String),
}

pub fn detect() -> DesktopEnvironment {
    let xdg = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    // Multiple values separated by ":" — primary is first
    let primary = xdg.split(':').next().unwrap_or("").to_uppercase();
    match primary.as_str() {
        "GNOME" | "GNOME-FLASHBACK" | "UBUNTU:GNOME" => DesktopEnvironment::Gnome,
        "PANTHEON" => DesktopEnvironment::Pantheon,
        "X-CINNAMON" => DesktopEnvironment::Cinnamon,
        "BUDGIE" | "BUDGIE:GNOME" => DesktopEnvironment::Budgie,
        "MATE" => DesktopEnvironment::Mate,
        "XFCE" => DesktopEnvironment::Xfce,
        "KDE" => DesktopEnvironment::KdePlasma,
        "HYPRLAND" => DesktopEnvironment::Hyprland,
        "SWAY" => DesktopEnvironment::Sway,
        other => DesktopEnvironment::Other(other.to_string()),
    }
}

pub fn supports_csd(de: &DesktopEnvironment) -> bool {
    matches!(de, DesktopEnvironment::Gnome
                 | DesktopEnvironment::Pantheon
                 | DesktopEnvironment::Cinnamon
                 | DesktopEnvironment::Budgie)
}
```

`platform.info()` includes `de: DesktopEnvironment` so the JS adapter can branch.

## Title bar

### CSD-friendly DEs (GNOME, Pantheon, Cinnamon, Budgie)

In `chrome: 'custom'` mode, call `gtk_window.set_titlebar(None)` to remove the GTK header bar; the plugin's HTML titlebar takes over. (Tauri's tao layer exposes the GTK window via `Window::gtk_window()`.) Apply Adwaita CSS tokens for a `AdwHeaderBar`-flavored look.

### KDE / Plasma

**Leave SSD intact.** Do not call `set_titlebar(None)`; the chrome remains server-side. `<Titlebar />` and `<WindowControls />` return `null` even in `chrome: 'custom'`. We document this as a known-and-deliberate gap.

### Other DEs

Default to Adwaita-light skin if `chrome: 'custom'` is requested; SSD if not.

## Menu bar

### Auto-detection

At startup the plugin pings `com.canonical.AppMenu.Registrar` on the session bus. Any DE that exposes this service — KDE with its Global Menu plasmoid, XFCE with `xfce4-appmenu-plugin`, etc. — will respond. The result is stored as `globalMenuAvailable: bool` and included in `platform.info()`.

Because the DBus ping is async but `platform_info()` is synchronous, the detection runs once at plugin init via `tauri::async_runtime::block_on` with a 200 ms timeout, and the result is cached in a `std::sync::OnceLock<bool>`. Any timeout is treated as `false`.

```rust
// Sketch — src/platform/linux.rs
use zbus::Connection;

pub async fn probe_global_menu(conn: &Connection) -> bool {
    tokio::time::timeout(
        std::time::Duration::from_millis(200),
        conn.call_method(
            Some("com.canonical.AppMenu.Registrar"),
            "/com/canonical/AppMenu/Registrar",
            Some("org.freedesktop.DBus.Peer"),
            "Ping",
            &(),
        ),
    )
    .await
    .map(|r| r.is_ok())
    .unwrap_or(false)
}

static GLOBAL_MENU_AVAILABLE: OnceLock<bool> = OnceLock::new();

pub fn global_menu_available() -> bool {
    *GLOBAL_MENU_AVAILABLE.get_or_init(|| {
        tauri::async_runtime::block_on(async {
            let Ok(conn) = Connection::session().await else { return false };
            probe_global_menu(&conn).await
        })
    })
}
```

### Routing (zero developer branching required)

`menu.applyDeclarative(schema)` is the same call regardless of platform. The plugin routes internally:

| Condition | Route | `<MenuBar>` |
|-----------|-------|-------------|
| `globalMenuAvailable = true` | Export dbusmenu tree; call `Registrar.RegisterWindow(xid, menuPath)` | returns `null` |
| `globalMenuAvailable = false`, `chrome: 'custom'`, CSD DE | HTML `<MenuBar>` | renders |
| `globalMenuAvailable = false`, `chrome: 'native'` | nothing | returns `null` |

### dbusmenu protocol (v1.1)

When `globalMenuAvailable = true`, the plugin exports a `com.canonical.dbusmenu` service at path `/com/binbuf/native_ui/menu/{window_id}` on the session bus:

1. Implement `GetLayout`, `GetGroupProperties`, `AboutToShowGroup`, `EventGroup` per the [freedesktop dbusmenu spec](https://www.freedesktop.org/wiki/Specifications/dbusmenu-spec/).
2. Map `MenuSchema` nodes to dbusmenu layout — each node is `(id: i32, properties: a{sv}, children: av)`.
3. On reconciler update, emit `LayoutUpdated(revision: u32, parent_id: i32)` and `ItemsPropertiesUpdated` signals.
4. Handle `Event` / `EventGroup` calls from the DE for item activation; forward as `native-ui://menu-action`.

Dependency: `zbus` (already brought in by `ashpd`). Use `#[zbus::interface]` macro. No new crate needed.

### KDE Wayland: XID vs surface handle

`Registrar.RegisterWindow(xid: u32, menuPath: s)` takes an X11 window ID. On X11 or XWayland this is available via Tauri's `Window::hwnd()` (tao exposes the underlying X11 XID). On Wayland-native KDE (no `DISPLAY` set), KWin exposes `org.kde.KWin.PlasmaShell` for surface-based menu registration instead.

Detection: if `WAYLAND_DISPLAY` is set and `DISPLAY` is not → attempt KWin Wayland path; otherwise use XID. The Wayland-native KDE path is **deferred to v1.2**. Document as a known gap.

### Scope

All dbusmenu registration work is **v1.1**. MVP behaviour:
- `global_menu_available()` detection runs at plugin init and the result is cached.
- Result is included in `platform.info()` as `globalMenuAvailable`.
- `menu.applyDeclarative` on Linux returns `Ok(())` with `tracing::warn!("native-ui: Linux dbusmenu registration is best-effort until v1.1")`.
- `<MenuBar>` already respects `globalMenuAvailable = true` and returns `null` (even in MVP, so apps don't render a duplicate HTML bar while the DE shows the global one).

## Theme / accent / contrast detection — `ashpd`

Use **`ashpd`** (Rust + zbus wrapper for XDG Desktop Portals, ~550K downloads/month) for theme/accent/contrast detection through `org.freedesktop.appearance`. This is the portable, Flatpak-safe path. Falling back to `gsettings` is non-portable and breaks under sandboxing.

```rust
// Sketch
use ashpd::desktop::settings::Settings;

let settings = Settings::new().await?;

// Theme
let scheme = settings.read::<u32>("org.freedesktop.appearance", "color-scheme").await?;
// 0 = no preference, 1 = prefer dark, 2 = prefer light

// Accent
let accent = settings.read::<(f64, f64, f64)>("org.freedesktop.appearance", "accent-color").await?;

// Contrast
let contrast = settings.read::<u32>("org.freedesktop.appearance", "contrast").await?;
// 0 = no preference, 1 = high
```

Subscribe via `Settings::receive_setting_changed()` and re-emit the standard `native-ui://*` events.

GNOME 47+ added `accent-color` to the portal; on older GNOME the call returns `Err(Method)` and we fall back to a sentinel `"blue"` Adwaita default (`#3584e4`).

## Reduced motion

XDG portal exposes `org.freedesktop.appearance.reduce-motion`. If unavailable, query `gsettings` *only* if not in a sandbox — detect via `flatpak-info` presence in `/.flatpak-info`.

## Adwaita CSS tokens

libadwaita 1.4+ exposes its design as CSS variables. Mirror these in `@native-ui/tokens` for `:root[data-platform="linux"][data-de="gnome"]`:

```css
:root[data-platform="linux"][data-de="gnome"],
:root[data-platform="linux"][data-de="pantheon"] {
  --nui-window-bg: #fafafa;          /* --window-bg-color */
  --nui-window-fg: rgba(0,0,0,0.9);
  --nui-headerbar-bg: #ebebeb;       /* --headerbar-bg-color */
  --nui-card-bg: #ffffff;            /* --card-bg-color */
  --nui-sidebar-bg: #ebebeb;         /* --sidebar-bg-color */
  --nui-window-radius: 12px;
  --nui-dim-opacity: 0.55;           /* --dim-opacity */
  --nui-disabled-opacity: 0.5;
  /* Accent palette (libadwaita 1.6+ exposed all 9): */
  --nui-accent-blue: #3584e4;
  --nui-accent-teal: #2190a4;
  --nui-accent-green: #3a944a;
  --nui-accent-yellow: #c88800;
  --nui-accent-orange: #ed5b00;
  --nui-accent-red: #e62d42;
  --nui-accent-pink: #d56199;
  --nui-accent-purple: #9141ac;
  --nui-accent-slate: #6f8396;
}
```

Dark mode applies via `:root[data-platform="linux"][data-color-scheme="dark"]` and uses Adwaita's dark values. See [08-theming.md](./08-theming.md).

Components that should map cleanly to Adwaita primitives:

- Header bar → `AdwHeaderBar`
- View switcher → `AdwViewSwitcher`
- Action / expander / switch row → `AdwActionRow` / `AdwExpanderRow` / `AdwSwitchRow`
- Preferences page (boxed-list pattern) → `AdwPreferencesPage`
- Toolbar → `AdwToolbarView`
- Split view → `AdwNavigationSplitView`
- Status / placeholder page → `AdwStatusPage`
- Banner → `AdwBanner`
- Toast → `AdwToast`
- Dialog → `AdwDialog`

(Component implementations are post-MVP. Tokens are scaffolded in MVP for the kitchen-sink to read.)

## Fonts

**Cantarell** (OFL 1.1, GNOME default), **Inter Variable** (OFL 1.1), **Noto Sans** Latin (OFL 1.1) are all freely bundleable. The recommended stack:

```css
font-family: "Cantarell", "Inter Variable", "Noto Sans", system-ui, sans-serif;
```

Note `system-ui` does *not* pick up the user's GTK font preference. For high fidelity, read `gsettings get org.gnome.desktop.interface font-name` and inject as `--nui-font-system` — but only if not in a Flatpak sandbox. Document this as a "low-priority enhancement" for v1.

## Translucency: skip Linux

`window-vibrancy` is explicitly Unsupported on Linux: *"Blur and any vibrancy effects are controlled by the compositor installed on the end-user system."*

KWin has `_KDE_NET_WM_BLUR_BEHIND_REGION` (X11) and `org_kde_kwin_blur` (Wayland), but Mutter has nothing public. We document translucency as macOS/Windows-only. KDE blur is an opt-in advanced feature considered for v1.x; not in MVP.

## System tray

Native via `tauri::tray::TrayIconBuilder` (built into Tauri 2 core). Linux requires `libayatana-appindicator` or `libappindicator3` at the system level. Tooltips are largely unsupported across Linux (we omit them on Linux specifically). Menu cannot be removed once set (only mutated) — the [declarative reconciler](./07-menu-and-tray.md) handles this by always mutating, never removing-then-recreating.

Wayland flakiness (Issue #14234) — document AppImage as the recommended Linux distribution format.

## Accessibility

AT-SPI / Orca works because WebKitGTK exposes the DOM accessibility tree to AT-SPI; standard ARIA "just works." Less battle-tested than VoiceOver/Narrator; some ARIA patterns ship lingering bugs. AccessKit's Linux backend is less mature than its Windows/macOS backends — we don't promise Orca parity.

## Sandboxing

Test all three Linux distribution targets:

- `.deb` — works for system tray on X11; flaky on Wayland
- AppImage — most reliable for system tray on Wayland; recommended
- Flatpak — sandbox-safe via portal usage; `ashpd` is the only sustainable detection path

Document Flatpak permissions required (typically only `--share=network` if the app needs network; portals handle the rest).

## Error handling specifics

- All `ashpd` calls are async and fallible. The Rust side wraps them in `tokio::time::timeout(Duration::from_millis(500), ...)` so a stuck DBus broker never blocks startup. On timeout, fall back to defaults and emit `tracing::warn!`.
- If `gtk_window.set_titlebar(None)` is called on a non-CSD-friendly DE, the call is a no-op (the plugin checks `supports_csd(de)` first) and we emit a `tracing::info!`.
- If `XDG_CURRENT_DESKTOP` is empty (some minimal Linux setups), `de = Other("")` and the chrome path defaults to Adwaita-light + SSD intact.

## MVP scope on Linux

- Compile cleanly on Linux runners.
- `platform_info()` returns valid `{ os: 'linux', de: ... }`.
- `theme_get` and `theme_subscribe` work via `ashpd`.
- All `chrome_*` commands return `Ok(())` and emit a `tracing::warn!("native-ui: chrome customization is best-effort on Linux until v1.1")`.
- Kitchen-sink renders without errors, with the Adwaita-light token set. No claim of native parity.

## Open questions

- Whether to ship Cantarell at all in MVP (it's only used on Linux; bundling it for macOS/Windows users is wasted bytes). Lean toward shipping it but tree-shaking via tokens-as-CSS-only.
- Whether `accent-color` v2 portal is queryable with backwards-compat fallback when GNOME 47 isn't installed — yes, we read `Err(Method)` and default.
- Long-term: should we test against `wpewebkit` as an alternative to WebKitGTK? Out of MVP scope.
