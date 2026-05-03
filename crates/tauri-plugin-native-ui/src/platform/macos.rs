// SPDX-License-Identifier: MIT OR Apache-2.0

//! macOS platform implementation.
//!
//! Future home of: NSAppearance observation, traffic-light inset, vibrancy
//! application, NSWindowDelegate proxying. See
//! `docs/design/03-platform-macos.md`.
//!
//! Currently implements:
//! - `platform_info` (uses thread-safe `NSProcessInfo`, no main-thread hop)
//! - `theme_snapshot` (NSApplication / NSColor / NSWorkspace — AppKit
//!   main-thread-only; the `theme_get` command hops via
//!   `crate::with_main_thread`).

use crate::error::PluginError;
use crate::models::{
    AccentColor, AppliedKind, BackdropApplied, BackdropOptions, BackdropType, ColorScheme,
    Contrast, OperatingSystem, PlatformInfo, ThemeSnapshot, TitleBarApplied, TitleBarOptions,
    TitleBarStyle, TrafficLightInset, VibrancyMaterial,
};
use crate::Result;
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSAppearanceCustomization, NSApplication, NSColor, NSColorSpace, NSWindow, NSWindowButton,
    NSWindowStyleMask, NSWindowTitleVisibility, NSWorkspace,
};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, Runtime};

pub fn init() {}

/// Wire up live observers for theme, accent, contrast, and reduced-motion.
///
/// We use `NSNotificationCenter::addObserverForName:object:queue:usingBlock:`
/// (and the analogous `NSDistributedNotificationCenter` variant) so the
/// closure can capture `AppHandle<R>` and the shared diff state directly —
/// avoiding the `objc2::define_class!` ivar dance for a single-callback
/// observer. Task 12's `NSWindowDelegate` work *will* use `define_class!`
/// because it needs multiple selectors and a `Drop` impl, but here a block
/// is materially simpler.
///
/// All three registrations hop to the AppKit main thread first (notification
/// centers themselves are documented as thread-safe, but `theme_snapshot()`
/// for the initial state read isn't).
pub fn subscribe<R: Runtime>(
    app: AppHandle<R>,
) -> std::result::Result<(), Box<dyn std::error::Error>> {
    use block2::RcBlock;
    use objc2_foundation::{
        ns_string, NSDistributedNotificationCenter, NSNotification, NSNotificationName,
    };
    use std::ptr::NonNull;

    crate::with_main_thread(&app.clone(), move |_mtm| {
        let initial = theme_snapshot();
        let state = Arc::new(Mutex::new(super::subscription::State::new(initial)));

        let distributed = NSDistributedNotificationCenter::defaultCenter();
        let workspace = NSWorkspace::sharedWorkspace();
        let workspace_center = workspace.notificationCenter();

        // Each block closure clones the AppHandle and Arc<State>. Blocks
        // are upgraded into `RcBlock` so the runtime retains them; we then
        // hand `&DynBlock` to the Foundation API.
        let make_block = |app: AppHandle<R>, state: Arc<Mutex<super::subscription::State>>| {
            RcBlock::new(move |_n: NonNull<NSNotification>| {
                let next = theme_snapshot();
                super::subscription::emit_diff(&app, &state, next);
            })
        };

        // Theme block additionally walks every delegate-registered window
        // and re-applies its traffic-light inset, since macOS resets button
        // origins to (0,0) on `effectiveAppearance` flips. See task 12 step 4.
        //
        // The reposition is posted via `run_on_main_thread` rather than
        // executed inline because `NSDistributedNotificationCenter` does not
        // promise the block runs on the AppKit main thread, and
        // `reposition_traffic_lights` is documented as main-thread-only.
        let theme_block = {
            let app = app.clone();
            let state = state.clone();
            RcBlock::new(move |_n: NonNull<NSNotification>| {
                let next = theme_snapshot();
                super::subscription::emit_diff(&app, &state, next);
                let app_for_hop = app.clone();
                let _ = app.run_on_main_thread(move || {
                    if let Some(registry) = tauri::Manager::try_state::<
                        super::macos_delegate::DelegateRegistry,
                    >(&app_for_hop)
                    {
                        registry.for_each(|delegate| delegate.force_reposition());
                    }
                });
            })
        };
        let accent_block = make_block(app.clone(), state.clone());
        let a11y_block = make_block(app.clone(), state.clone());

        // SAFETY: `addObserverForName:...` accepts `nil` for object/queue
        // (run on the posting thread) and a sendable block. Our block is
        // `Send` because it closes over `AppHandle<R>` (Send + Sync) and
        // `Arc<Mutex<…>>` (Send + Sync). The notification name strings are
        // `'static` Foundation singletons.
        unsafe {
            // AppleInterfaceThemeChangedNotification — light/dark toggle.
            let theme_name: &NSNotificationName = ns_string!("AppleInterfaceThemeChangedNotification");
            let _theme_token = distributed.addObserverForName_object_queue_usingBlock(
                Some(theme_name),
                None,
                None,
                &theme_block,
            );
            std::mem::forget(_theme_token);

            // NSSystemColorsDidChangeNotification — accent / control tint.
            let accent_name: &NSNotificationName = ns_string!("NSSystemColorsDidChangeNotification");
            let _accent_token = distributed.addObserverForName_object_queue_usingBlock(
                Some(accent_name),
                None,
                None,
                &accent_block,
            );
            std::mem::forget(_accent_token);

            // NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification —
            // contrast + reduced-motion. Posted on the *workspace*
            // notification center, not the distributed one.
            let a11y_name: &NSNotificationName =
                ns_string!("NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification");
            let _a11y_token = workspace_center.addObserverForName_object_queue_usingBlock(
                Some(a11y_name),
                None,
                None,
                &a11y_block,
            );
            std::mem::forget(_a11y_token);
        }

        // Leak the blocks so the runtime can keep dispatching to them for
        // the rest of the app's lifetime — MVP subscriptions are
        // app-lifetime per `docs/tasks/06-signal-subscriptions.md`
        // "Out of scope". The notification-center observer tokens above
        // hold strong refs to them too, so this is belt-and-braces.
        std::mem::forget(theme_block);
        std::mem::forget(accent_block);
        std::mem::forget(a11y_block);
    })?;

    Ok(())
}

/// Build a [`PlatformInfo`] for the running macOS host.
///
/// `supports_liquid_glass` is gated on macOS 26 (Tahoe); `supports_vibrancy`
/// follows the `macos-private-api` Cargo feature, since vibrancy materials
/// require the private-API code path that is not Mac-App-Store eligible.
pub fn platform_info() -> PlatformInfo {
    let version = os_version_string();
    let major: u32 = version
        .split('.')
        .next()
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);

    PlatformInfo {
        os: OperatingSystem::Macos,
        version,
        de: None,
        global_menu_available: None,
        is_app_store_build: detect_app_store_build(),
        supports_mica: false,
        supports_acrylic: false,
        supports_liquid_glass: major >= 26,
        supports_vibrancy: cfg!(feature = "macos-private-api"),
        // Default; overridden by callers that have inspected the host's
        // tauri.conf.json window decoration setting. See
        // docs/design/06-chrome-modes.md#failure-modes.
        has_native_decorations: true,
    }
}

/// Read the OS version via `NSProcessInfo.operatingSystemVersion`.
///
/// Equivalent to `sw_vers -productVersion` in semantics. Returns
/// `"<major>.<minor>.<patch>"`, e.g. `"14.5.0"`.
fn os_version_string() -> String {
    use objc2_foundation::NSProcessInfo;
    let info = NSProcessInfo::processInfo();
    let v = info.operatingSystemVersion();
    format!("{}.{}.{}", v.majorVersion, v.minorVersion, v.patchVersion)
}

/// Best-effort detect whether the binary is a Mac App Store build.
///
/// Heuristic: MAS apps have a `_MASReceipt/receipt` file under
/// `NSBundle.mainBundle.appStoreReceiptURL`. MVP returns `false` and defers
/// the actual check — see `docs/tasks/04-platform-info.md` "Out of scope".
fn detect_app_store_build() -> bool {
    false
}

/// Read the current AppKit theme: scheme, accent, contrast, reduced-motion.
///
/// All four reads are AppKit-main-thread-only. When called off the main
/// thread (e.g. from a unit test that bypasses Tauri), `MainThreadMarker::new()`
/// returns `None` and we fall back to the cross-platform default snapshot —
/// the `theme_get` command always hops via `crate::with_main_thread` so the
/// IPC path always sees real values.
pub fn theme_snapshot() -> ThemeSnapshot {
    let Some(mtm) = MainThreadMarker::new() else {
        return super::default_snapshot();
    };
    ThemeSnapshot {
        scheme: read_color_scheme(mtm),
        accent: read_accent(),
        contrast: read_contrast(),
        reduced_motion: read_reduced_motion(),
    }
}

/// Inspect `NSApplication.effectiveAppearance.name` and classify it as
/// light vs dark. The AppKit names we care about are `NSAppearanceNameAqua`,
/// `NSAppearanceNameDarkAqua`, plus the high-contrast variants — all dark
/// names contain the substring "Dark" so a substring check is sufficient.
fn read_color_scheme(mtm: MainThreadMarker) -> ColorScheme {
    let app = NSApplication::sharedApplication(mtm);
    let appearance = app.effectiveAppearance();
    let name = appearance.name();
    if name.to_string().contains("Dark") {
        ColorScheme::Dark
    } else {
        ColorScheme::Light
    }
}

/// Read `NSColor.controlAccentColor` and convert it into 8-bit sRGB.
///
/// `controlAccentColor` is documented as a "dynamic" color whose color space
/// is unspecified; we pin it to sRGB via `colorUsingColorSpace:` before
/// extracting components. Falls back to the static system blue if the
/// conversion fails (theoretically only on a misconfigured display profile).
fn read_accent() -> AccentColor {
    let accent = NSColor::controlAccentColor();
    let srgb = accent
        .colorUsingColorSpace(&NSColorSpace::sRGBColorSpace())
        .unwrap_or_else(NSColor::blueColor);

    // CGFloat is `f64` on aarch64-apple-darwin and x86_64-apple-darwin (both
    // currently supported targets). The `.clamp(0.0, 1.0)` guards against
    // wide-gamut color spaces returning components > 1 after conversion.
    let to_u8 = |f: f64| (f.clamp(0.0, 1.0) * 255.0).round() as u8;
    AccentColor {
        rgba: [
            to_u8(srgb.redComponent()),
            to_u8(srgb.greenComponent()),
            to_u8(srgb.blueComponent()),
            to_u8(srgb.alphaComponent()),
        ],
        name: None,
    }
}

/// Read the "Increase Contrast" accessibility preference via NSWorkspace.
fn read_contrast() -> Contrast {
    let workspace = NSWorkspace::sharedWorkspace();
    if workspace.accessibilityDisplayShouldIncreaseContrast() {
        Contrast::Increased
    } else {
        Contrast::Standard
    }
}

/// Read the "Reduce Motion" accessibility preference via NSWorkspace.
fn read_reduced_motion() -> bool {
    let workspace = NSWorkspace::sharedWorkspace();
    workspace.accessibilityDisplayShouldReduceMotion()
}

/// Apply a title-bar configuration to the given Tauri webview window.
///
/// All AppKit calls hop to the main thread via [`crate::with_main_thread`].
/// This applies *initial* state only — the dynamic re-positioning delegate
/// (re-running on theme/fullscreen toggles) lands in
/// [task 12](../../../docs/tasks/12-macos-traffic-light-delegate.md).
///
/// `_scheme` is unused on macOS — `NSWindow` follows the app's
/// `NSAppearance`, which AppKit updates from the system theme automatically.
/// We accept it to keep the cross-platform dispatcher signature uniform.
///
/// Returns the applied snapshot so callers can echo it through the
/// `native-ui://chrome-changed` event.
pub fn apply_titlebar<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &TitleBarOptions,
    _scheme: ColorScheme,
) -> Result<TitleBarApplied> {
    // Grab the raw NSWindow pointer on the calling thread; the actual AppKit
    // mutations run on the main thread under `with_main_thread`. Wrapping as
    // `usize` keeps the closure `Send` (raw pointers are `!Send` by default).
    let raw = window.ns_window()?;
    let ns_window_addr: usize = raw as usize;
    let opts = opts.clone();
    let app = window.app_handle().clone();
    // The closure captures one clone of `AppHandle` to forward into the
    // delegate registry; the outer `app` is borrowed by `with_main_thread`,
    // which would conflict with a move-capture, so we clone explicitly.
    let app_for_closure = app.clone();
    let label = window.label().to_owned();

    let applied = crate::with_main_thread(&app, move |mtm| {
        // SAFETY: `run_on_main_thread` posted us to the AppKit main thread,
        // and Tauri owns the NSWindow for the duration of the
        // `WebviewWindow`. The pointer was valid at the time it was read, and
        // the closure cannot outlive the synchronous `apply_titlebar` call
        // (the channel inside `with_main_thread` blocks until completion).
        let ns_window: &NSWindow = unsafe {
            let ptr = ns_window_addr as *mut NSWindow;
            &*ptr
        };
        let applied = apply_on_main_thread(ns_window, &opts);

        // Install (or update) the dynamic re-positioning delegate when the
        // window actually needs dynamic correction:
        // - `Overlay` style always installs (custom-chrome consumers expect
        //   the inset to survive theme/fullscreen toggles even if they don't
        //   pass an explicit inset).
        // - `Native` style installs only when the consumer passes an inset
        //   (otherwise AppKit's default placement is correct and the
        //   delegate would be a pure overhead).
        // - `Transparent` style has no traffic lights at all.
        let needs_delegate = match opts.style {
            TitleBarStyle::Overlay => true,
            TitleBarStyle::Native => opts.inset.is_some(),
            TitleBarStyle::Transparent => false,
        };
        if needs_delegate {
            super::macos_delegate::install_or_update(
                &app_for_closure,
                ns_window,
                &label,
                opts.inset,
                mtm,
            );
        }

        applied
    })?;

    Ok(applied)
}

/// Inner main-thread routine — split out so the unsafe AppKit block lives in
/// one place. Idempotent: re-applying the same options is a no-op for
/// `setStyleMask` / `setTitleVisibility`.
fn apply_on_main_thread(ns_window: &NSWindow, opts: &TitleBarOptions) -> TitleBarApplied {
    let style_mask = match opts.style {
        TitleBarStyle::Native => {
            NSWindowStyleMask::Titled
                | NSWindowStyleMask::Closable
                | NSWindowStyleMask::Miniaturizable
                | NSWindowStyleMask::Resizable
        }
        TitleBarStyle::Overlay => {
            NSWindowStyleMask::Titled
                | NSWindowStyleMask::FullSizeContentView
                | NSWindowStyleMask::Closable
                | NSWindowStyleMask::Miniaturizable
                | NSWindowStyleMask::Resizable
        }
        TitleBarStyle::Transparent => {
            NSWindowStyleMask::Borderless | NSWindowStyleMask::Resizable
        }
    };

    // SAFETY: every call below is documented as main-thread-only; we are on
    // the main thread per `with_main_thread`'s contract. Each setter is
    // idempotent and accepts the value types we pass.
    unsafe {
        ns_window.setStyleMask(style_mask);
        match opts.style {
            TitleBarStyle::Overlay => {
                ns_window.setTitlebarAppearsTransparent(true);
                ns_window.setTitleVisibility(NSWindowTitleVisibility::Hidden);
            }
            TitleBarStyle::Native => {
                ns_window.setTitlebarAppearsTransparent(false);
                ns_window.setTitleVisibility(NSWindowTitleVisibility::Visible);
            }
            TitleBarStyle::Transparent => {
                // Borderless window mask — no titlebar / traffic lights to
                // configure. `setTitleVisibility` is a no-op without a
                // titled window so we deliberately skip it.
            }
        }
        if let Some(transparent) = opts.transparent {
            ns_window.setOpaque(!transparent);
            let bg = if transparent {
                NSColor::clearColor()
            } else {
                NSColor::windowBackgroundColor()
            };
            ns_window.setBackgroundColor(Some(&bg));
        }
        if let Some(inset) = opts.inset {
            // Insets are only meaningful when traffic lights exist; skip the
            // borderless / transparent style.
            if !matches!(opts.style, TitleBarStyle::Transparent) {
                reposition_traffic_lights(ns_window, inset);
            }
        }
    }

    TitleBarApplied {
        style: opts.style,
        inset: opts.inset,
        transparent: opts.transparent.unwrap_or(false),
    }
}

/// Apply (or clear) a window backdrop.
///
/// `safe_mode` (or the absence of the `macos-private-api` Cargo feature)
/// short-circuits to [`AppliedKind::CssFallback`] without touching AppKit —
/// the JS adapter sets a `nui-backdrop-{type}` class on `<html>` and the
/// `@native-ui/tokens` `backdrop-fallback.css` rule paints the approximation.
/// This is the App-Store-eligible path; see
/// `docs/design/03-platform-macos.md#app-store-eligibility-and-safe-mode`.
///
/// `BackdropType::Mica` / `Acrylic` / `Tabbed` come back as
/// [`PluginError::Unsupported`] — they are Windows-only kinds. The JS adapter
/// is responsible for not asking macOS for a Windows backdrop in the first
/// place (the platform-info capability flags expose this), but we hard-fail
/// rather than silently coerce so a buggy caller surfaces the error loudly.
///
/// `BackdropType::LiquidGlass` falls through to CSS today: `window-vibrancy
/// 0.6` does not yet expose the macOS 26 `NSGlassEffectView` API. Once that
/// lands upstream the version-gate will switch this to `AppliedKind::Native`.
pub fn apply_backdrop<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &BackdropOptions,
    safe_mode: bool,
) -> Result<BackdropApplied> {
    use BackdropType::*;

    // Hard-fail Windows-only kinds before any platform work — keeps the
    // error surface deterministic regardless of the safe-mode branch.
    match opts.r#type {
        Mica | Acrylic | Tabbed => {
            return Err(PluginError::Unsupported(
                "Mica/Acrylic/Tabbed are Windows-only backdrop kinds",
            ));
        }
        _ => {}
    }

    if safe_mode || cfg!(not(feature = "macos-private-api")) {
        // CSS fallback — we don't touch AppKit at all. The JS adapter
        // listens for `native-ui://chrome-changed` and adds the
        // `nui-backdrop-{type}` class on the `<html>` root.
        return Ok(BackdropApplied {
            r#type: opts.r#type,
            applied: AppliedKind::CssFallback,
        });
    }

    if matches!(opts.r#type, LiquidGlass) {
        // Until window-vibrancy ships the NSGlassEffectView path, we cannot
        // apply Liquid Glass natively. Return the CSS fallback so the JS
        // adapter still paints *something* and consumers can flag-flip.
        tracing::info!(
            target: "tauri-plugin-native-ui",
            "BackdropType::LiquidGlass falls through to CSS fallback — \
             pending window-vibrancy NSGlassEffectView support"
        );
        return Ok(BackdropApplied {
            r#type: LiquidGlass,
            applied: AppliedKind::CssFallback,
        });
    }

    // From here `opts.r#type` is `None` or `Vibrancy`. window-vibrancy is
    // main-thread-only (it touches NSVisualEffectView), so we hop via the
    // shared helper. The `WebviewWindow` is `Send + 'static + Clone`, so we
    // can move a clone into the closure.
    let window = window.clone();
    let opts = opts.clone();
    let app = window.app_handle().clone();

    crate::with_main_thread(&app, move |_mtm| apply_backdrop_on_main_thread(&window, &opts))?
}

/// Inner main-thread routine — split out so the `unsafe`-free
/// `window-vibrancy` calls live in one place. Returns the doubly-wrapped
/// `Result<Result<…>>` so the caller's `?` after `with_main_thread` can flatten
/// both layers.
fn apply_backdrop_on_main_thread<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    opts: &BackdropOptions,
) -> Result<BackdropApplied> {
    use window_vibrancy::{apply_vibrancy, clear_vibrancy, NSVisualEffectState};
    use BackdropType::*;

    match opts.r#type {
        None => {
            // `clear_vibrancy` returns `Ok(false)` if no NSVisualEffectView
            // tag was present (i.e. we never applied one). That's the
            // expected initial state on a freshly-created window — we treat
            // it as success so a "reset to system default" call is
            // idempotent.
            clear_vibrancy(window).map_err(|e| PluginError::Platform(e.to_string()))?;
            Ok(BackdropApplied {
                r#type: None,
                applied: AppliedKind::Native,
            })
        }
        Vibrancy => {
            let material = map_material(opts.material.unwrap_or(VibrancyMaterial::WindowBackground));
            apply_vibrancy(window, material, Some(NSVisualEffectState::Active), Option::<f64>::None)
                .map_err(|e| PluginError::Platform(e.to_string()))?;
            Ok(BackdropApplied {
                r#type: Vibrancy,
                applied: AppliedKind::Native,
            })
        }
        // The other variants (`None` aside) are filtered out before this
        // call; the match is exhaustive but the early returns keep the
        // happy path clear.
        Mica | Acrylic | Tabbed => Err(PluginError::Unsupported(
            "Mica/Acrylic/Tabbed are Windows-only backdrop kinds",
        )),
        LiquidGlass => Err(PluginError::Unsupported(
            "Liquid Glass requires window-vibrancy NSGlassEffectView support",
        )),
    }
}

/// Map our serializable [`VibrancyMaterial`] subset onto the
/// `window-vibrancy` enum. The IPC-facing enum is intentionally narrower
/// than `NSVisualEffectMaterial` — we only ship the semantic-material
/// subset (10.14+) that consumers actually use in app UI.
fn map_material(m: VibrancyMaterial) -> window_vibrancy::NSVisualEffectMaterial {
    use window_vibrancy::NSVisualEffectMaterial as M;
    match m {
        VibrancyMaterial::WindowBackground => M::WindowBackground,
        VibrancyMaterial::Sidebar => M::Sidebar,
        VibrancyMaterial::HeaderView => M::HeaderView,
        VibrancyMaterial::HudWindow => M::HudWindow,
        VibrancyMaterial::Sheet => M::Sheet,
        VibrancyMaterial::Selection => M::Selection,
        VibrancyMaterial::Menu => M::Menu,
        VibrancyMaterial::Popover => M::Popover,
        VibrancyMaterial::Titlebar => M::Titlebar,
        VibrancyMaterial::UnderWindowBackground => M::UnderWindowBackground,
        VibrancyMaterial::UnderPageBackground => M::UnderPageBackground,
    }
}

/// Re-origin the close / miniaturize / zoom buttons for a custom-chrome
/// titlebar inset. Default spacing between buttons is ~20 pt — preserved here
/// so a single `inset` value places the whole row consistently.
///
/// SAFETY: caller must be on the AppKit main thread and pass a valid
/// `NSWindow` whose style mask includes `Titled` (otherwise
/// `standardWindowButton:` returns `nil` for every kind, which we handle).
///
/// `pub(crate)` so [`super::macos_delegate::TrafficLightDelegate`] can call
/// it from its lifecycle handlers — the delegate is the dynamic counterpart
/// to this initial-application helper.
pub(crate) unsafe fn reposition_traffic_lights(ns_window: &NSWindow, inset: TrafficLightInset) {
    for (kind, dx) in [
        (NSWindowButton::CloseButton, 0.0_f64),
        (NSWindowButton::MiniaturizeButton, 19.0),
        (NSWindowButton::ZoomButton, 38.0),
    ] {
        if let Some(button) = ns_window.standardWindowButton(kind) {
            let mut origin = button.frame().origin;
            origin.x = inset.x + dx;
            origin.y = inset.y;
            button.setFrameOrigin(origin);
        }
    }
}

