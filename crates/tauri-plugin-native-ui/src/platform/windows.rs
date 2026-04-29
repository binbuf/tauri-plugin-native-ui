// SPDX-License-Identifier: MIT OR Apache-2.0

//! Windows platform implementation.
//!
//! Future home of: DWM Mica/Acrylic application, immersive-dark-mode toggle,
//! Snap Layouts hit-testing. See `docs/design/04-platform-windows.md`.
//!
//! Currently implements:
//! - `platform_info` (via `RtlGetVersion`, bypassing the manifest spoof).
//! - `theme_snapshot` (WinRT `UISettings` for scheme + accent;
//!   `SystemParametersInfoW` for high-contrast and client-area-animation
//!   preferences).

use crate::error::PluginError;
use crate::models::{
    AccentColor, AppliedKind, BackdropApplied, BackdropOptions, BackdropType, ColorScheme,
    Contrast, OperatingSystem, PlatformInfo, ThemeSnapshot, TitleBarApplied, TitleBarOptions,
    TitleBarStyle,
};
use crate::Result;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime};
use windows::core::Result as WinResult;
use windows::Foundation::TypedEventHandler;
use windows::Wdk::System::SystemServices::RtlGetVersion;
use windows::Win32::Foundation::{BOOL, HWND};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE,
};
use windows::Win32::System::SystemInformation::OSVERSIONINFOW;
use windows::Win32::UI::Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW};
use windows::Win32::UI::WindowsAndMessaging::{
    SetWindowPos, SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION, SPI_GETHIGHCONTRAST,
    SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
    SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};
use windows::UI::ViewManagement::{UIColorType, UISettings};

/// Sentinel value for `DWMWA_BORDER_COLOR`: "no border" on Windows 11 — sets
/// the 1 px frame border to transparent so dark-mode windows don't render the
/// default light-grey hairline. Not exposed by the `windows` crate as a named
/// constant; the value is documented under
/// <https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute>.
const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;

pub fn init() {}

/// Wire up live listeners for theme/accent (via `UISettings::ColorValuesChanged`)
/// and contrast/reduced-motion (via a 1.5 s polling task — `WM_SETTINGCHANGE`
/// requires HWND subclassing which lands with [task 14](../../docs/tasks/14-windows-snap-layouts.md)).
///
/// Both paths call into the shared
/// [`super::subscription::emit_diff`] helper so duplicates from rapid-fire
/// `ColorValuesChanged` callbacks don't leak through to JS.
pub fn subscribe<R: Runtime>(app: AppHandle<R>) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let initial = theme_snapshot();
    let state = Arc::new(Mutex::new(super::subscription::State::new(initial)));

    // 1. WinRT `UISettings::ColorValuesChanged` for scheme + accent.
    //    The handler fires on a WinRT thread; `app.emit` (and the Mutex)
    //    are both `Send + Sync`, so no marshaling to a Tauri-main task is
    //    needed here. We deliberately keep `_settings` alive for the rest
    //    of the app lifetime — dropping it would unregister the handler.
    match register_color_listener(app.clone(), state.clone()) {
        Ok(settings) => {
            // Leak the settings handle so the registration outlives the
            // function. App-lifetime is the explicit MVP contract.
            std::mem::forget(settings);
        }
        Err(err) => {
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "UISettings::ColorValuesChanged registration failed: {err}; \
                 theme/accent change events will not fire"
            );
        }
    }

    // 2. Polling task for contrast + reduced-motion. SPI_GETHIGHCONTRAST
    //    and SPI_GETCLIENTAREAANIMATION change rarely (user toggles a
    //    Settings checkbox), so 1.5 s latency is well within human
    //    perception of "live" without burning measurable CPU.
    let poll_app = app.clone();
    let poll_state = state.clone();
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(1500));
        // First tick fires immediately; skip it so we don't re-emit values
        // identical to the snapshot we already cached.
        interval.tick().await;
        loop {
            interval.tick().await;
            let next = theme_snapshot();
            emit_diff_with_titlebar(&poll_app, &poll_state, next);
        }
    });

    Ok(())
}

/// Wrapper around [`super::subscription::emit_diff`] that *also* re-applies
/// the immersive-dark-mode flag to every open window when the OS scheme
/// changes — the OS doesn't propagate the attribute to existing windows on a
/// user-initiated light/dark toggle, so without this the caption stays
/// stuck on the value it had at window-creation time.
///
/// Reads the previous scheme out of `state` *before* `emit_diff` swaps it,
/// so we can compare against the new snapshot without re-locking the mutex.
fn emit_diff_with_titlebar<R: Runtime>(
    app: &AppHandle<R>,
    state: &Mutex<super::subscription::State>,
    next: ThemeSnapshot,
) {
    let prev_scheme = state
        .lock()
        .map(|guard| guard.last.scheme)
        .unwrap_or(next.scheme);
    let next_scheme = next.scheme;
    super::subscription::emit_diff(app, state, next);
    if prev_scheme != next_scheme {
        reapply_titlebar_theme(app, next_scheme);
    }
}

/// Register a `ColorValuesChanged` handler on a fresh `UISettings`. Returns
/// the `UISettings` so the caller can keep it alive — dropping the COM
/// reference would unregister the event token.
fn register_color_listener<R: Runtime>(
    app: AppHandle<R>,
    state: Arc<Mutex<super::subscription::State>>,
) -> WinResult<UISettings> {
    let settings = UISettings::new()?;
    let handler: TypedEventHandler<UISettings, windows::core::IInspectable> =
        TypedEventHandler::new(move |_sender, _args| {
            let next = theme_snapshot();
            emit_diff_with_titlebar(&app, &state, next);
            Ok(())
        });
    let _token = settings.ColorValuesChanged(&handler)?;
    Ok(settings)
}

/// Build a [`PlatformInfo`] for the running Windows host.
///
/// Capability flags are derived from the build number:
/// - Mica (`DWMSBT_MAINWINDOW`): Windows 11 21H2+ (build ≥ 22000).
/// - Acrylic (`DwmSetWindowAttribute`): Windows 10 1809+ (build ≥ 17763).
pub fn platform_info() -> PlatformInfo {
    let v = rtl_get_version();
    let build = v.dwBuildNumber;

    PlatformInfo {
        os: OperatingSystem::Windows,
        version: format!(
            "{}.{}.{} ({})",
            v.dwMajorVersion, v.dwMinorVersion, v.dwBuildNumber, build
        ),
        de: None,
        global_menu_available: None,
        // Could read AppXPackageId via WinRT to detect Store builds — out of
        // MVP scope (see task 04 "Out of scope").
        is_app_store_build: false,
        supports_mica: build >= 22000,
        supports_acrylic: build >= 17763,
        supports_liquid_glass: false,
        supports_vibrancy: false,
        has_native_decorations: true,
    }
}

/// Wrap `RtlGetVersion` (NTDLL) to bypass the manifest-based spoofing that
/// `GetVersionExW` applies to unmanifested binaries on Windows 8+.
fn rtl_get_version() -> OSVERSIONINFOW {
    let mut info = OSVERSIONINFOW {
        dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
        ..Default::default()
    };
    // SAFETY: `RtlGetVersion` only writes into `info`, which is a valid,
    // sized, zero-initialized OSVERSIONINFOW. Always succeeds with
    // STATUS_SUCCESS on supported Windows versions.
    unsafe {
        let _ = RtlGetVersion(&mut info);
    }
    info
}

/// Read the current Windows theme: scheme via `UISettings::Background`
/// luminance, accent via `UISettings::Accent`, contrast via
/// `SPI_GETHIGHCONTRAST`, reduced motion via `SPI_GETCLIENTAREAANIMATION`.
///
/// All four reads are thread-safe — WinRT activates the `UISettings`
/// agile object, and the SPI calls are documented as MTA-safe. Falls back to
/// the cross-platform default if WinRT activation fails (most likely cause:
/// the binary being run from a Windows-to-go session without WinRT, which we
/// don't formally support).
pub fn theme_snapshot() -> ThemeSnapshot {
    match try_theme_snapshot() {
        Ok(snapshot) => snapshot,
        Err(err) => {
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "theme_snapshot fell back to defaults: {err}"
            );
            super::default_snapshot()
        }
    }
}

/// Inner fallible read; the public wrapper turns any error into a default
/// snapshot. Splitting this out keeps the error-handling concerns localized
/// (and makes it cheap to add `tracing::warn!` on the failure path).
fn try_theme_snapshot() -> WinResult<ThemeSnapshot> {
    let settings = UISettings::new()?;

    let bg = settings.GetColorValue(UIColorType::Background)?;
    let scheme = if perceived_luminance(bg.R, bg.G, bg.B) < 0.5 {
        ColorScheme::Dark
    } else {
        ColorScheme::Light
    };

    let accent_raw = settings.GetColorValue(UIColorType::Accent)?;
    let accent = AccentColor {
        // `Color` is `{ A, R, G, B }`; we serialize as `[r, g, b, a]`.
        rgba: [accent_raw.R, accent_raw.G, accent_raw.B, accent_raw.A],
        name: None,
    };

    Ok(ThemeSnapshot {
        scheme,
        accent,
        contrast: read_contrast(),
        reduced_motion: read_reduced_motion(),
    })
}

/// Rec. 601 perceived luminance, normalized to [0, 1]. We threshold this at
/// 0.5 to classify the system background as light vs dark — same heuristic
/// the WinUI XAML stack uses for `RequestedTheme`.
fn perceived_luminance(r: u8, g: u8, b: u8) -> f32 {
    (0.299 * r as f32 + 0.587 * g as f32 + 0.114 * b as f32) / 255.0
}

/// Read `SPI_GETHIGHCONTRAST` and check the `HCF_HIGHCONTRASTON` flag.
///
/// On error (e.g. extremely stripped-down Windows installs), default to
/// `Standard` — the user-facing impact of getting this wrong is purely
/// cosmetic, so silent degradation beats erroring at the IPC layer.
fn read_contrast() -> Contrast {
    let mut hc = HIGHCONTRASTW {
        cbSize: std::mem::size_of::<HIGHCONTRASTW>() as u32,
        ..Default::default()
    };
    // SAFETY: `pvparam` points at a valid, sized `HIGHCONTRASTW` whose
    // `cbSize` matches the type's size. The kernel writes at most `cbSize`
    // bytes. `SPI_GETHIGHCONTRAST` ignores the post-write update flags.
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_GETHIGHCONTRAST,
            hc.cbSize,
            Some(&mut hc as *mut _ as *mut _),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS::default(),
        )
    };
    if ok.is_ok() && (hc.dwFlags.0 & HCF_HIGHCONTRASTON.0) != 0 {
        Contrast::Increased
    } else {
        Contrast::Standard
    }
}

/// Apply a title-bar configuration to the given Tauri webview window.
///
/// MVP boundary cases handled here:
/// - `Native` — sets `DWMWA_USE_IMMERSIVE_DARK_MODE` from `scheme`, clears
///   the Windows 11 light-grey hairline border via `DWMWA_BORDER_COLOR =
///   NONE`, then kicks `SWP_FRAMECHANGED` so DWM repaints the OS-drawn
///   caption with the new dark/light state. This is the v1 happy path.
/// - `Overlay` / `Transparent` — emits a `tracing::info!` and returns
///   `Ok(_)` *without* mutating the HWND. Custom-chrome on Windows requires
///   the `WM_NCCALCSIZE` / `WM_NCHITTEST` subclass that lands in
///   [task 14](../../../docs/tasks/14-windows-snap-layouts.md); applying
///   half of the work here would leave the window with no titlebar and no
///   working caption-button hit-testing — a strictly worse state than
///   no-op.
///
/// Per the "two chrome modes, no skin tool" guidance, this command does *not*
/// mutate `decorations` at runtime; the consumer's `tauri.conf.json` is the
/// single source of truth and the TS adapter's `bootstrap()` asserts it
/// matches the requested chrome mode.
pub fn apply_titlebar<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &TitleBarOptions,
    scheme: ColorScheme,
) -> Result<TitleBarApplied> {
    let hwnd = window_hwnd(window)?;
    apply_titlebar_to_hwnd(hwnd, opts, scheme)?;

    // Custom-chrome modes need the HWND-subclass-based hit-test handler
    // (Win 11 Snap Layouts, NCCALCSIZE compensation, caption-hover events).
    // Native chrome is OS-driven; installing the subclass there would just
    // override the OS-drawn caption and break native title-bar behavior, so
    // we gate strictly on the requested style.
    match opts.style {
        TitleBarStyle::Overlay | TitleBarStyle::Transparent => {
            super::windows_subclass::install_subclass(window.app_handle(), window)?;
        }
        TitleBarStyle::Native => {}
    }

    Ok(TitleBarApplied {
        style: opts.style,
        inset: opts.inset,
        transparent: opts.transparent.unwrap_or(false),
    })
}

/// Pull the HWND out of a Tauri `WebviewWindow` and re-wrap it into this
/// crate's `windows = "0.58"` `HWND` newtype.
///
/// Tauri 2 currently links `windows = "0.61"`; both major versions define
/// `HWND` as `pub struct HWND(pub *mut c_void)` so the `.0` field copy is a
/// zero-cost re-typing — but the nominal type identity differs, which is why
/// `windows::Win32::UI::WindowsAndMessaging::SetWindowPos` won't accept the
/// upstream value directly.
fn window_hwnd<R: Runtime>(window: &tauri::WebviewWindow<R>) -> Result<HWND> {
    let raw = window.hwnd().map_err(PluginError::from)?;
    Ok(HWND(raw.0))
}

/// Push the immersive-dark-mode + border-color attributes through DWM and
/// (for `Native`) trigger a frame-change repaint. Split out from
/// `apply_titlebar` so [`reapply_titlebar_theme`] can re-run *just* the
/// theme-dependent attributes against an arbitrary window without rebuilding
/// the full options struct.
fn apply_titlebar_to_hwnd(hwnd: HWND, opts: &TitleBarOptions, scheme: ColorScheme) -> Result<()> {
    // Win 11 ordering rule: set IMMERSIVE_DARK_MODE *before* anything that
    // might cause DWM to re-render the caption (e.g. `SWP_FRAMECHANGED`),
    // otherwise the caption flashes at the previous color for one frame.
    set_immersive_dark_mode(hwnd, matches!(scheme, ColorScheme::Dark));
    set_border_color_none(hwnd);

    match opts.style {
        TitleBarStyle::Native => {
            // Force DWM to recompute and repaint the non-client area with
            // the freshly-set attributes. This is the canonical Win32
            // "redraw the frame" trigger.
            //
            // SAFETY: `SetWindowPos` accepts a null `hwndinsertafter` when
            // `SWP_NOZORDER` is set, and the size / position arguments are
            // ignored under `SWP_NOSIZE | SWP_NOMOVE`. The HWND is owned by
            // Tauri for the duration of the surrounding `WebviewWindow`.
            unsafe {
                SetWindowPos(
                    hwnd,
                    HWND(std::ptr::null_mut()),
                    0,
                    0,
                    0,
                    0,
                    SWP_FRAMECHANGED
                        | SWP_NOMOVE
                        | SWP_NOSIZE
                        | SWP_NOZORDER
                        | SWP_NOACTIVATE,
                )
                .map_err(|e| PluginError::Platform(format!("SetWindowPos: {e}")))?;
            }
        }
        TitleBarStyle::Overlay | TitleBarStyle::Transparent => {
            // Custom-chrome path. The subclass install itself happens in
            // `apply_titlebar` (one rung up the call stack) where we have
            // an `AppHandle` to register the per-HWND state into. The
            // immersive-dark-mode + border-color attributes already applied
            // above carry over correctly even with the subclass attached —
            // DWM doesn't get confused by the `MARGINS{-1,-1,-1,-1}` we set
            // in `install_subclass` because that extends the *frame*, not
            // the OS-drawn caption.
        }
    }
    Ok(())
}

/// Set `DWMWA_USE_IMMERSIVE_DARK_MODE` to `dark`. Errors are intentionally
/// swallowed: the attribute is unsupported on Win 10 builds < 17763 and
/// returns `E_INVALIDARG` there, but the rest of `apply_titlebar` should
/// still complete (the caller wants a frame redraw regardless).
fn set_immersive_dark_mode(hwnd: HWND, dark: bool) {
    let value: BOOL = BOOL(dark as i32);
    // SAFETY: `pvattribute` points at a properly-aligned, sized `BOOL` (4
    // bytes), `cbattribute` matches that size, and the HWND is owned by the
    // calling `WebviewWindow`. The DWM call is documented as thread-safe.
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &value as *const BOOL as *const _,
            std::mem::size_of::<BOOL>() as u32,
        );
    }
}

/// Clear the Windows 11 light-grey 1 px hairline border on dark-mode windows
/// by setting `DWMWA_BORDER_COLOR` to the `NONE` sentinel
/// (`0xFFFFFFFE`). No-op on Win 10 (attribute unrecognized → `E_INVALIDARG`,
/// which we ignore).
fn set_border_color_none(hwnd: HWND) {
    let color: u32 = DWMWA_COLOR_NONE;
    // SAFETY: same argument validity as `set_immersive_dark_mode` —
    // a properly-aligned, sized `u32` whose `cbattribute` matches.
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &color as *const u32 as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

/// Re-apply `DWMWA_USE_IMMERSIVE_DARK_MODE` (and the matching border-color
/// reset) to every webview window on the app handle.
///
/// Called from the theme-changed branch of [`subscribe`] — the OS does *not*
/// automatically propagate the immersive-dark-mode flag to existing windows
/// when the user toggles light/dark, so without this re-application the
/// caption stays at the value it had when the window was first shown.
///
/// Errors per-window are logged at `tracing::warn!` and swallowed; we don't
/// want one bad HWND (e.g. a window mid-close) to abort the loop for
/// every other window.
pub fn reapply_titlebar_theme<R: Runtime>(app: &AppHandle<R>, scheme: ColorScheme) {
    let dark = matches!(scheme, ColorScheme::Dark);
    for (label, window) in app.webview_windows() {
        match window_hwnd(&window) {
            Ok(hwnd) => {
                set_immersive_dark_mode(hwnd, dark);
                set_border_color_none(hwnd);
                // Frame-change kick so the caption visually flips without
                // waiting for the next user-initiated repaint (resize,
                // focus, …).
                //
                // SAFETY: same as `apply_titlebar_to_hwnd` — null
                // `hwndinsertafter` is legal under `SWP_NOZORDER`, and
                // `SWP_NOSIZE | SWP_NOMOVE` make the geometry args inert.
                let _ = unsafe {
                    SetWindowPos(
                        hwnd,
                        HWND(std::ptr::null_mut()),
                        0,
                        0,
                        0,
                        0,
                        SWP_FRAMECHANGED
                            | SWP_NOMOVE
                            | SWP_NOSIZE
                            | SWP_NOZORDER
                            | SWP_NOACTIVATE,
                    )
                };
            }
            Err(err) => {
                tracing::warn!(
                    target: "tauri-plugin-native-ui",
                    "reapply_titlebar_theme: window {label} has no HWND: {err}"
                );
            }
        }
    }
}

/// Apply (or clear) a window backdrop via `window-vibrancy`.
///
/// Capability gating uses the same build-number heuristic as
/// [`PlatformInfo::supports_mica`] / [`PlatformInfo::supports_acrylic`]:
/// - Mica + Tabbed: build ≥ 22000 (Win 11 21H2; Tabbed is 22H2 but the API
///   is rejected gracefully on older Win 11 builds — see the upstream
///   `window-vibrancy` source).
/// - Acrylic: build ≥ 17763 (Win 10 1809).
///
/// Anything below the gate returns `AppliedKind::CssFallback`. The IPC
/// surface stays the same so the JS adapter can branch on `applied`
/// without re-running its own version check.
///
/// `_safe_mode` is accepted to keep the cross-platform dispatcher signature
/// uniform but unused on Windows: there is no Mac-App-Store-equivalent
/// gate here.
pub fn apply_backdrop<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &BackdropOptions,
    _safe_mode: bool,
) -> Result<BackdropApplied> {
    use window_vibrancy::{
        apply_acrylic, apply_mica, apply_tabbed, clear_acrylic, clear_mica, clear_tabbed,
    };
    use BackdropType::*;

    let info = platform_info();

    match opts.r#type {
        None => {
            // Best-effort clear of all three. Each individual `clear_*` call
            // returns `Err(UnsupportedPlatformVersion)` on builds where the
            // attribute was never recognized; we deliberately swallow those
            // so that "reset to system default" is idempotent regardless of
            // which kind was previously applied.
            let _ = clear_mica(window);
            let _ = clear_acrylic(window);
            let _ = clear_tabbed(window);
            Ok(BackdropApplied {
                r#type: None,
                applied: AppliedKind::Native,
            })
        }
        Mica => {
            if !info.supports_mica {
                return Ok(BackdropApplied {
                    r#type: Mica,
                    applied: AppliedKind::CssFallback,
                });
            }
            apply_mica(window, opts.dark)
                .map_err(|e| PluginError::Platform(e.to_string()))?;
            Ok(BackdropApplied {
                r#type: Mica,
                applied: AppliedKind::Native,
            })
        }
        Acrylic => {
            if !info.supports_acrylic {
                return Ok(BackdropApplied {
                    r#type: Acrylic,
                    applied: AppliedKind::CssFallback,
                });
            }
            // `None` accent-color tint preserves the system default. We
            // can wire this through `BackdropOptions` if consumers ever
            // need it — see docs/tasks/11-applybackdrop.md "Notes".
            // Fully-qualified `Option::None` because `use BackdropType::*`
            // above brings `None` into scope as the backdrop kind.
            apply_acrylic(window, Option::<window_vibrancy::Color>::None)
                .map_err(|e| PluginError::Platform(e.to_string()))?;
            Ok(BackdropApplied {
                r#type: Acrylic,
                applied: AppliedKind::Native,
            })
        }
        Tabbed => {
            // Tabbed (Mica Alt) is 22H2+ but `supports_mica` (build ≥ 22000)
            // is the closest cheap gate. window-vibrancy rejects the
            // attribute itself on pre-22H2 builds; we treat that as the CSS
            // fallback path on older Win 11 too. See the design note in
            // docs/design/04-platform-windows.md.
            if !info.supports_mica {
                return Ok(BackdropApplied {
                    r#type: Tabbed,
                    applied: AppliedKind::CssFallback,
                });
            }
            apply_tabbed(window, opts.dark)
                .map_err(|e| PluginError::Platform(e.to_string()))?;
            Ok(BackdropApplied {
                r#type: Tabbed,
                applied: AppliedKind::Native,
            })
        }
        Vibrancy | LiquidGlass => Err(PluginError::Unsupported(
            "Vibrancy/LiquidGlass are macOS-only backdrop kinds",
        )),
    }
}

/// Read `SPI_GETCLIENTAREAANIMATION` — the "Show animations in Windows"
/// setting under Ease of Access. The SPI returns `TRUE` when animations are
/// enabled, so reduced-motion is the *negation*.
fn read_reduced_motion() -> bool {
    let mut animations: BOOL = BOOL(0);
    // SAFETY: `pvparam` points at a valid, properly-aligned `BOOL` (4 bytes).
    // `SPI_GETCLIENTAREAANIMATION` writes exactly `sizeof(BOOL)` bytes.
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_GETCLIENTAREAANIMATION,
            0,
            Some(&mut animations as *mut _ as *mut _),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS::default(),
        )
    };
    // If the call fails, assume animations are enabled (i.e. reduced motion
    // is *off*) — same conservative default the platform uses when the SPI
    // is unsupported.
    ok.is_ok() && !animations.as_bool()
}
