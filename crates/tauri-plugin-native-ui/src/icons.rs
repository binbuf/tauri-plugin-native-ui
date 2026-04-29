// SPDX-License-Identifier: MIT OR Apache-2.0

//! Tray-icon bitmap resolution.
//!
//! Backed by the PNG subset baked from `@native-ui/icons`'s
//! `scripts/bake-tray.ts`. The TS side rasterises a small set of
//! tray-relevant SVGs to `<name>-16.png` and `<name>-32.png`; this module
//! `include_bytes!`s them under the `tray-icons` Cargo feature and
//! decodes the chosen size into a `tauri::image::Image` via Tauri's
//! built-in PNG decoder (the feature also activates `tauri/image-png`).
//!
//! When the `tray-icons` feature is **off** (the default), every lookup
//! returns [`PluginError::Unsupported`] — consumers must supply
//! `TraySchema.iconRgba` themselves. Keeping the icons opt-in keeps the
//! base crate small and lets binary-size-sensitive consumers skip the
//! tray bitmaps entirely.
//!
//! See `docs/design/09-icons.md § tray icons` and
//! `docs/tasks/18-icons-package.md § step 7`.

use crate::{error::PluginError, models::OperatingSystem, Result};

/// Density-aware bitmap selection. Mirrors the macOS / Windows tray
/// rendering pipeline:
///
///  - macOS HiDPI menu bars expect a 32×32 bitmap at the natural DPI; the
///    OS scales internally for low-DPI displays. Templated.
///  - Windows 11 tray expects 16×16 (1×) or 32×32 (2×). The shell handles
///    DPI via the per-monitor v2 awareness flag the plugin sets at init.
///  - Linux DBus indicators take whatever PNG you hand them; we default to
///    32×32 for consistency.
///
/// We always pick 32×32 today. The `_platform` argument is reserved for
/// future routing (e.g. shipping platform-specific glyphs without a
/// separate registry entry).
#[allow(dead_code)] // unused when `tray-icons` is off
fn preferred_size(_platform: OperatingSystem) -> u32 {
    32
}

/// Resolve a logical icon name to a `tauri::image::Image`. Returns
/// `Unsupported` when the `tray-icons` feature is disabled, when the name
/// is unknown, or when the bundled bitmap fails to decode.
#[cfg(feature = "tray-icons")]
pub fn resolve_tray_icon(
    name: &str,
    platform: OperatingSystem,
) -> Result<tauri::image::Image<'static>> {
    let size = preferred_size(platform);
    let bytes = lookup_bitmap(name, size).ok_or_else(|| {
        PluginError::InvalidArgument(format!(
            "no bundled tray bitmap for '{name}' at {size}x{size}; \
             supply `iconRgba` or pick a registered name"
        ))
    })?;
    // `Image::from_bytes` lives behind Tauri's `image-png` feature; the
    // `tray-icons` feature on this crate enables it transitively. The
    // resulting `Image` owns its RGBA buffer (via `Cow::Owned`), so we can
    // hand it back as `'static`.
    let image = tauri::image::Image::from_bytes(bytes)
        .map_err(|e| PluginError::Platform(format!("tray-icon decode: {e}")))?;
    Ok(image.to_owned())
}

#[cfg(not(feature = "tray-icons"))]
pub fn resolve_tray_icon(
    _name: &str,
    _platform: OperatingSystem,
) -> Result<tauri::image::Image<'static>> {
    Err(PluginError::Unsupported(
        "tray-icons feature is disabled; rebuild the plugin with \
         `--features tray-icons` or supply `TraySchema.iconRgba`",
    ))
}

/// Lookup table for the baked PNGs. Adding a new tray name here is a
/// three-step change:
///
///   1. Add the source SVG to `packages/icons/scripts/tray-sources/<name>.svg`.
///   2. Run `pnpm --filter @native-ui/icons build:tray` to materialise the
///      `<name>-16.png` / `<name>-32.png` outputs.
///   3. Append the match arms below.
///
/// Kept manual rather than glob-scanning a directory at compile time so
/// missing assets are loud build failures (the `include_bytes!` macro
/// errors out at compile time on a missing path).
#[cfg(feature = "tray-icons")]
fn lookup_bitmap(name: &str, size: u32) -> Option<&'static [u8]> {
    macro_rules! tray_png {
        ($name:literal, $size:literal) => {
            include_bytes!(concat!(
                "../../../packages/icons/src/sprite/tray/",
                $name,
                "-",
                stringify!($size),
                ".png"
            ))
            .as_slice()
        };
    }

    match (name, size) {
        ("app", 16) => Some(tray_png!("app", 16)),
        ("app", 32) => Some(tray_png!("app", 32)),
        ("notification-active", 16) => Some(tray_png!("notification-active", 16)),
        ("notification-active", 32) => Some(tray_png!("notification-active", 32)),
        ("notification-idle", 16) => Some(tray_png!("notification-idle", 16)),
        ("notification-idle", 32) => Some(tray_png!("notification-idle", 32)),
        ("record-active", 16) => Some(tray_png!("record-active", 16)),
        ("record-active", 32) => Some(tray_png!("record-active", 32)),
        ("play", 16) => Some(tray_png!("play", 16)),
        ("play", 32) => Some(tray_png!("play", 32)),
        ("pause", 16) => Some(tray_png!("pause", 16)),
        ("pause", 32) => Some(tray_png!("pause", 32)),
        ("stop", 16) => Some(tray_png!("stop", 16)),
        ("stop", 32) => Some(tray_png!("stop", 32)),
        ("record", 16) => Some(tray_png!("record", 16)),
        ("record", 32) => Some(tray_png!("record", 32)),
        ("bell", 16) => Some(tray_png!("bell", 16)),
        ("bell", 32) => Some(tray_png!("bell", 32)),
        ("cog", 16) => Some(tray_png!("cog", 16)),
        ("cog", 32) => Some(tray_png!("cog", 32)),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(feature = "tray-icons"))]
    #[test]
    fn unsupported_when_feature_disabled() {
        let err = resolve_tray_icon("app", OperatingSystem::Macos).unwrap_err();
        assert!(matches!(err, PluginError::Unsupported(_)));
    }
}
