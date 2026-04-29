// SPDX-License-Identifier: MIT OR Apache-2.0

// Mirrors `crates/tauri-plugin-native-ui/src/models.rs` field-for-field.
// Keep the two in sync by hand — see docs/design/14-risks.md#risk-14.

export type OperatingSystem = "macos" | "windows" | "linux";

export type DesktopEnvironment =
  | "gnome"
  | "pantheon"
  | "cinnamon"
  | "budgie"
  | "mate"
  | "xfce"
  | "kde-plasma"
  | "hyprland"
  | "sway"
  | "other";

export interface PlatformInfo {
  os: OperatingSystem;
  version: string;
  de: DesktopEnvironment | null;
  globalMenuAvailable: boolean | null;
  isAppStoreBuild: boolean;
  supportsMica: boolean;
  supportsAcrylic: boolean;
  supportsLiquidGlass: boolean;
  supportsVibrancy: boolean;
  hasNativeDecorations: boolean;
}

export type ColorScheme = "light" | "dark";

export type Contrast = "standard" | "increased";

export interface AccentColor {
  rgba: [number, number, number, number];
  name: string | null;
}

export interface ThemeSnapshot {
  scheme: ColorScheme;
  accent: AccentColor;
  contrast: Contrast;
  reducedMotion: boolean;
}

// Title-bar style. Mirrors Rust `TitleBarStyle` (`#[serde(rename_all = "camelCase")]`).
//
// - `native`      — system title bar (default).
// - `overlay`     — full-size content view + transparent titlebar + hidden title.
// - `transparent` — borderless, no title bar at all.
export type TitleBarStyle = "native" | "overlay" | "transparent";

export interface TrafficLightInset {
  x: number;
  y: number;
}

export interface TitleBarOptions {
  style: TitleBarStyle;
  inset?: TrafficLightInset | null;
  label?: string | null;
  transparent?: boolean | null;
}

export interface TitleBarApplied {
  style: TitleBarStyle;
  inset: TrafficLightInset | null;
  transparent: boolean;
}

// Backdrop kinds. Mirrors Rust `BackdropType` (`#[serde(rename_all = "kebab-case")]`).
//
// - `none`         — clear any prior backdrop (idempotent reset).
// - `mica`         — Win 11 21H2+.
// - `acrylic`      — Win 10 1809+.
// - `tabbed`       — Win 11 22H2+ (Mica Alt).
// - `vibrancy`     — macOS NSVisualEffectView (private-API; safe-mode falls
//                    back to CSS `backdrop-filter`).
// - `liquid-glass` — macOS 26+ NSGlassEffectView (CSS-only until upstream
//                    `window-vibrancy` ships the API).
export type BackdropType =
  | "none"
  | "mica"
  | "acrylic"
  | "tabbed"
  | "vibrancy"
  | "liquid-glass";

// Subset of `NSVisualEffectMaterial` exposed across IPC. Mirrors Rust
// `VibrancyMaterial` (`#[serde(rename_all = "kebab-case")]`).
export type VibrancyMaterial =
  | "window-background"
  | "sidebar"
  | "header-view"
  | "hud-window"
  | "sheet"
  | "selection"
  | "menu"
  | "popover"
  | "titlebar"
  | "under-window-background"
  | "under-page-background";

export interface BackdropOptions {
  type: BackdropType;
  /** macOS only — defaults to `window-background`. */
  material?: VibrancyMaterial | null;
  /** Win 11 22H2+ Mica/Tabbed dark-mode override. `null` follows the system. */
  dark?: boolean | null;
  label?: string | null;
}

/**
 * Caption-button rectangle in **physical pixels** (multiply CSS coords by
 * `devicePixelRatio` before sending). Half-open: `[left, right) x
 * [top, bottom)`. Mirrors Rust `CaptionRect` in
 * `crates/tauri-plugin-native-ui/src/models.rs`.
 */
export interface CaptionRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The three caption-button rects the JS adapter reports to Rust so the Win
 * 11 Snap-Layouts HWND subclass can answer `WM_NCHITTEST` correctly.
 * Mirrors Rust `CaptionButtonRects`.
 */
export interface CaptionButtonRects {
  min: CaptionRect;
  max: CaptionRect;
  close: CaptionRect;
}

/**
 * Payload of `chrome.setCaptionButtonRects`. `label` defaults to the
 * consumer's `"main"` window when null/undefined. Mirrors Rust
 * `CaptionButtonRectsPayload`.
 */
export interface CaptionButtonRectsPayload extends CaptionButtonRects {
  label?: string | null;
}

// Discriminator on the `applied` field of `BackdropApplied`. Lets consumers
// branch (e.g. disable a parallax animation that only makes sense over real
// vibrancy) without re-running their own version check.
export type AppliedKind = "native" | "css-fallback" | "noop";

export interface BackdropApplied {
  type: BackdropType;
  applied: AppliedKind;
}
