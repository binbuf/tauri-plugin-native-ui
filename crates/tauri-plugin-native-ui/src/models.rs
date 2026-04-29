// SPDX-License-Identifier: MIT OR Apache-2.0

//! Serde types shared across the IPC boundary with `@native-ui/tauri`.
//!
//! The TS side in `packages/tauri-bindings/src/types.ts` is the canonical
//! mirror — keep them aligned by hand. See
//! `docs/design/02-rust-plugin.md#js-surface`.
//!
//! Additional models (`TitleBarOptions`, etc.) land in subsequent tasks.

use serde::{Deserialize, Serialize};

/// Snapshot of the current OS, version, and capability flags. Returned by the
/// `platform_info` command and consumed by the TS adapter's `bootstrap()` to
/// gate downstream branches (Mica, vibrancy, Liquid Glass, global menu, …).
///
/// Mirror in `packages/tauri-bindings/src/types.ts`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    /// Operating-system family.
    pub os: OperatingSystem,
    /// Human-readable OS version, e.g. `"14.5.0"`, `"11.0.22631 (22631)"`,
    /// `"Ubuntu 24.04 LTS"`.
    pub version: String,
    /// Linux desktop environment. `None` on macOS / Windows.
    pub de: Option<DesktopEnvironment>,
    /// Whether `com.canonical.AppMenu.Registrar` is owned on the session bus
    /// at plugin-init time. Linux only — `None` on macOS / Windows.
    pub global_menu_available: Option<bool>,
    /// Best-effort Mac App Store / WinRT-package detection. Always `false` in
    /// MVP — see `docs/tasks/04-platform-info.md` "Out of scope".
    pub is_app_store_build: bool,
    /// `true` on Windows 11 (build ≥ 22000).
    pub supports_mica: bool,
    /// `true` on Windows 10 1809+ (build ≥ 17763).
    pub supports_acrylic: bool,
    /// `true` on macOS 26 (Tahoe) +.
    pub supports_liquid_glass: bool,
    /// `true` on macOS when the `macos-private-api` Cargo feature is enabled.
    pub supports_vibrancy: bool,
    /// Default `true` — overridden by callers that have already inspected the
    /// host's `tauri.conf.json` window decoration setting. The TS adapter's
    /// `bootstrap({ chrome: 'custom' })` reads this to assert the consumer's
    /// configuration is correct. See
    /// `docs/design/06-chrome-modes.md#failure-modes`.
    pub has_native_decorations: bool,
}

/// Operating-system family.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum OperatingSystem {
    Macos,
    Windows,
    Linux,
}

/// Linux desktop environment, derived from `XDG_CURRENT_DESKTOP`. See
/// `docs/design/05-platform-linux.md#de-detection`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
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
    Other,
}

/// Snapshot of the current OS theme: scheme + accent + a11y signals.
///
/// Returned synchronously by the `theme_get` command. Subscription (push
/// updates via `native-ui://theme-changed` etc.) lands in task 06. The
/// initial values are also surfaced through the bootstrap `data-color-scheme`
/// / `data-accent-*` attributes so JS can read them on first paint without a
/// command round-trip — see `docs/design/08-theming.md#initial-values-avoid-runtime-token-computation`.
///
/// Mirror in `packages/tauri-bindings/src/types.ts`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeSnapshot {
    /// Light vs dark scheme. Drives `--nui-color-bg` / `--nui-color-fg`.
    pub scheme: ColorScheme,
    /// System accent color in sRGB.
    pub accent: AccentColor,
    /// Standard vs increased-contrast a11y preference.
    pub contrast: Contrast,
    /// `true` when the user has asked the OS to minimize animations.
    pub reduced_motion: bool,
}

/// Light vs dark color scheme.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ColorScheme {
    Light,
    Dark,
}

/// Accessibility contrast level. `Increased` corresponds to macOS
/// "Increase Contrast", Windows High Contrast, or GNOME `contrast = 1` in the
/// `org.freedesktop.appearance` portal.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Contrast {
    Standard,
    Increased,
}

/// System accent color, in sRGB. `rgba` is the canonical channel set; `name`
/// is only populated on Linux (GNOME 47+ accent-color portal exposes one of
/// nine named values: `blue`, `teal`, `green`, …). On macOS / Windows the
/// accent comes back as a continuous color and `name` is always `None`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccentColor {
    /// `[r, g, b, a]`, each 0–255.
    pub rgba: [u8; 4],
    /// Optional Adwaita name when the source is the freedesktop accent-color
    /// portal. `None` elsewhere.
    pub name: Option<String>,
}

/// Options for the `chrome_apply_titlebar` command.
///
/// Mirrors `TitleBarOptions` in `packages/tauri-bindings/src/types.ts`.
/// See `docs/design/06-chrome-modes.md` for the chrome-mode lifecycle and
/// `docs/design/03-platform-macos.md` for the macOS-specific semantics.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TitleBarOptions {
    /// Title-bar style. See [`TitleBarStyle`] for the enum semantics.
    pub style: TitleBarStyle,
    /// Optional traffic-light origin offset. Only applied on macOS; ignored on
    /// Windows / Linux. `None` leaves the system default.
    pub inset: Option<TrafficLightInset>,
    /// Window label; defaults to the calling window's main label if `None`.
    pub label: Option<String>,
    /// Required transparency state. macOS vibrancy needs `transparent: true`;
    /// `None` leaves the system default.
    pub transparent: Option<bool>,
}

/// Title-bar style enum. See `docs/design/06-chrome-modes.md`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TitleBarStyle {
    /// macOS native title bar (default).
    Native,
    /// macOS overlay style with hidden title (for custom-chrome). Equivalent
    /// to `titleBarStyle: Overlay` + `hiddenTitle: true` in `tauri.conf.json`.
    Overlay,
    /// Fully removed title bar — for `chrome: 'custom'` that doesn't want any
    /// system title-bar artifact. Equivalent to `titleBarStyle: Transparent`.
    Transparent,
}

/// Traffic-light origin offset, in points. The `(x, y)` pair positions the
/// close button; the others (miniaturize, zoom) are spaced ~20 pt to the
/// right at the same y. macOS-only.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrafficLightInset {
    pub x: f64,
    pub y: f64,
}

/// Result payload of the `chrome_apply_titlebar` command. Also emitted as
/// the `native-ui://chrome-changed` event payload so subscribers can react
/// to dynamic chrome changes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TitleBarApplied {
    pub style: TitleBarStyle,
    pub inset: Option<TrafficLightInset>,
    pub transparent: bool,
}

/// Options for the `chrome_apply_backdrop` command.
///
/// Mirrors `BackdropOptions` in `packages/tauri-bindings/src/types.ts`.
/// See `docs/design/06-chrome-modes.md#what-chromeapplybackdrop-does-in-each-mode`
/// and the per-OS docs (03 / 04) for platform semantics.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackdropOptions {
    /// The backdrop kind to apply. See [`BackdropType`] for the routing
    /// matrix (which kinds are native on which OS) and the safe-mode
    /// fallback semantics.
    pub r#type: BackdropType,
    /// macOS-only material selector. Defaults to
    /// [`VibrancyMaterial::WindowBackground`] when `None`. Ignored for
    /// non-`Vibrancy` backdrop types and on non-macOS targets.
    pub material: Option<VibrancyMaterial>,
    /// Win 11 22H2+ — explicit dark mode for Mica / Tabbed. `None` lets the
    /// OS pick based on the current system theme. Ignored on macOS / Linux.
    pub dark: Option<bool>,
    /// Window label; defaults to the calling window's main label if `None`.
    pub label: Option<String>,
}

/// Backdrop type. See `docs/design/06-chrome-modes.md` for the matrix.
///
/// Cross-platform-mismatched values (e.g. `Mica` on macOS) return a
/// `PluginError::Unsupported` — they are *never* silently coerced to the
/// nearest equivalent, so the JS adapter can branch deterministically on the
/// `applied` field.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum BackdropType {
    /// Clear any previously-applied backdrop. Idempotent.
    None,
    /// Win 11 21H2+ Mica.
    Mica,
    /// Win 10 1809+ Acrylic.
    Acrylic,
    /// Win 11 22H2+ Mica Alt (tabbed).
    Tabbed,
    /// macOS NSVisualEffectView. Requires `macos-private-api` feature +
    /// safe-mode off.
    Vibrancy,
    /// macOS 26+ NSGlassEffectView. Falls back to CSS until the
    /// `window-vibrancy` crate exposes a stable Liquid Glass API.
    LiquidGlass,
}

/// Subset of `NSVisualEffectMaterial` exposed across the IPC boundary. The
/// underlying `window-vibrancy` enum has more variants (deprecated pre-10.14
/// materials, plus `FullScreenUI`, `Tooltip`, `ContentBackground`); we ship
/// the semantic-material subset that's actually useful in app UI. Add more
/// as consumer demand surfaces.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum VibrancyMaterial {
    WindowBackground,
    Sidebar,
    HeaderView,
    HudWindow,
    Sheet,
    Selection,
    Menu,
    Popover,
    Titlebar,
    UnderWindowBackground,
    UnderPageBackground,
}

/// Result payload of `chrome_apply_backdrop`. Also re-broadcast on the
/// `native-ui://chrome-changed` event so subscribers can react without a
/// round-trip read. The `applied` discriminator is what consumers branch on
/// (e.g. disable a parallax animation that only makes sense over real
/// vibrancy).
///
/// `r#type` echoes the requested kind so a single subscriber can disambiguate
/// a stream of mixed events without holding extra per-call state.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackdropApplied {
    pub r#type: BackdropType,
    pub applied: AppliedKind,
}

/// Caption-button rectangle in physical pixels. The Win 11 Snap-Layouts
/// subclass uses these to answer `WM_NCHITTEST` so hovering the consumer-
/// drawn maximize button shows the OS Snap flyout. JS multiplies its
/// `getBoundingClientRect()` results by `devicePixelRatio` before reporting
/// — see `docs/tasks/14-windows-snap-layouts.md` step 10.
///
/// Half-open: `[left, right)` × `[top, bottom)` — matches the convention of
/// `RECT` in Win32 and avoids a one-pixel hit-test seam between adjacent
/// buttons.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CaptionRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

/// The three caption-button rects reported by the JS adapter. Mirrors
/// `CaptionButtonRects` in `packages/tauri-bindings/src/types.ts`.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CaptionButtonRects {
    pub min: CaptionRect,
    pub max: CaptionRect,
    pub close: CaptionRect,
}

/// Payload of `chrome_set_caption_button_rects`. Mirrors
/// `CaptionButtonRectsPayload` in `packages/tauri-bindings/src/types.ts`.
///
/// `label` defaults to the consumer's `"main"` window when `None`, matching
/// the convention used by the other `chrome_*` commands.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionButtonRectsPayload {
    pub min: CaptionRect,
    pub max: CaptionRect,
    pub close: CaptionRect,
    pub label: Option<String>,
}

/// Declarative description of an application or tray menu.
///
/// Mirrors `MenuSchema` in `packages/tauri-bindings/src/menu.ts`. The Rust
/// reconciler diffs successive snapshots of this tree against the live
/// `tauri::menu::Menu` and applies minimal mutations — see
/// `docs/design/07-menu-and-tray.md` and
/// [task 15](../../../docs/tasks/15-menu-reconciler.md).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MenuSchema {
    pub items: Vec<MenuItemNode>,
}

/// One node of a [`MenuSchema`]. Tag-discriminated so both Rust and the TS
/// mirror can match exhaustively without a heuristic on the field set.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum MenuItemNode {
    Submenu(SubmenuNode),
    Item(ItemNode),
    Check(CheckItemNode),
    Predefined(PredefinedItemNode),
    Separator,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SubmenuNode {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub enabled: Option<bool>,
    /// Mnemonic letter (Windows). Single character that appears in `label`.
    /// Used by the custom-chrome `<MenuBar>` for Alt+letter activation.
    /// Ignored on macOS / Linux native menus.
    #[serde(default)]
    pub mnemonic: Option<String>,
    pub items: Vec<MenuItemNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ItemNode {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub enabled: Option<bool>,
    #[serde(default)]
    pub accelerator: Option<String>,
    /// Resolved at render time by the icons package. Wired through the schema
    /// without rendering until [task 18](../../../docs/tasks/18-icons-package.md)
    /// lands.
    #[serde(default)]
    pub icon_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CheckItemNode {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub checked: Option<bool>,
    #[serde(default)]
    pub enabled: Option<bool>,
    #[serde(default)]
    pub accelerator: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PredefinedItemNode {
    pub kind: PredefinedKind,
}

/// Tauri-provided predefined menu items. Map onto
/// `tauri::menu::PredefinedMenuItem::*` in the reconciler. Some items are
/// macOS-only (`HideOthers`, `ShowAll`, `Services`, `About`); on Windows /
/// Linux those become no-ops at the reconciler level.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum PredefinedKind {
    Separator,
    Copy,
    Cut,
    Paste,
    SelectAll,
    Undo,
    Redo,
    Minimize,
    Maximize,
    Fullscreen,
    Hide,
    HideOthers,
    ShowAll,
    CloseWindow,
    Quit,
    About,
    Services,
    /// Not a Tauri predefined; the reconciler rejects this kind so consumers
    /// model "Help" with a regular [`ItemNode`] + custom action handler.
    Help,
}

/// Declarative tray description. The reconciler maintains a single
/// `tauri::tray::TrayIcon` (id `"native-ui-tray"`) and applies minimal
/// mutations across successive `applyDeclarative` calls. Mirrors
/// `TraySchema` in `packages/tauri-bindings/src/tray.ts`.
///
/// At least one of `iconName` / `iconRgba` should be supplied on the first
/// call — Tauri's tray icon needs *some* image on creation. `iconName`
/// resolution lands in [task 18](../../../docs/tasks/18-icons-package.md);
/// until then the reconciler returns `PluginError::Unsupported` for it.
///
/// `tooltip` is best-effort on Linux per
/// `docs/design/05-platform-linux.md#system-tray` — the platform's
/// indicator protocol does not surface tray tooltips, so the reconciler
/// silently skips it on Linux.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TraySchema {
    #[serde(default)]
    pub icon_name: Option<String>,
    #[serde(default)]
    pub icon_rgba: Option<TrayIconBitmap>,
    #[serde(default)]
    pub tooltip: Option<String>,
    #[serde(default)]
    pub menu: Option<MenuSchema>,
}

/// Raw RGBA bitmap for a tray icon, used when the consumer wants to ship
/// an icon out of band (e.g. a generated badge). `rgba.len()` must equal
/// `width * height * 4`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrayIconBitmap {
    pub rgba: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// Applied-kind discriminator for [`BackdropApplied`].
///
/// - `Native` — the OS compositor is doing the blur (NSVisualEffectView,
///   `DwmSetWindowAttribute(DWMWA_SYSTEMBACKDROP_TYPE, …)`, …).
/// - `CssFallback` — Rust did not touch the OS; the JS adapter should add
///   `nui-backdrop-{type}` to `<html>` so the CSS `backdrop-filter` rule in
///   `@native-ui/tokens` paints the approximation.
/// - `Noop` — unsupported on this OS / version and there is no useful CSS
///   fallback either (Linux, today).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum AppliedKind {
    Native,
    CssFallback,
    Noop,
}
