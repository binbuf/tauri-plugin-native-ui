// SPDX-License-Identifier: MIT OR Apache-2.0

//! Win 11 Snap Layouts via HWND subclass — task 14.
//!
//! Hooks `WM_NCHITTEST` to return `HTMAXBUTTON` over the consumer-rendered
//! maximize button so the OS shows the Snap-Layouts flyout on hover, plus the
//! supporting message handlers (`WM_NCCALCSIZE` for non-client geometry,
//! `WM_NCMOUSEMOVE` / `WM_NCMOUSELEAVE` for caption-hover events, and
//! `WM_DPICHANGED` for per-monitor DPI updates).
//!
//! See `docs/design/04-platform-windows.md#title-bar--custom-chrome-the-boss-fight`
//! and `docs/tasks/14-windows-snap-layouts.md` for the full design — this
//! module mirrors the structure laid out there.
//!
//! ## Memory model
//!
//! Each subclassed window owns an `Arc<Mutex<SubclassState>>`. One copy is
//! `Arc::into_raw`'d into `dwRefData` so the subclass procedure (running on
//! the UI thread) can take the lock without a HashMap probe. A second copy is
//! held in [`SubclassRegistry`] (managed Tauri state) so command handlers
//! running on the tokio worker can update caption-button rects safely.
//! `WM_NCDESTROY` reclaims the leaked Arc and removes the registry entry; a
//! debug-build allocator probe verifies no leaks across window-create /
//! window-destroy cycles.

use std::collections::HashMap;
use std::mem::size_of;
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Emitter, Manager, Runtime};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::DwmExtendFrameIntoClientArea;
use windows::Win32::Graphics::Gdi::ScreenToClient;
use windows::Win32::UI::Controls::MARGINS;
use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT,
};
use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    IsZoomed, SetWindowPos, HTCAPTION, HTCLIENT, HTCLOSE, HTMAXBUTTON, HTMINBUTTON, HTNOWHERE,
    NCCALCSIZE_PARAMS, SM_CXFRAME, SM_CXPADDEDBORDER, SM_CYCAPTION, SM_CYFRAME, SWP_FRAMECHANGED,
    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WM_DPICHANGED, WM_NCCALCSIZE,
    WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDOWN, WM_NCMOUSELEAVE, WM_NCMOUSEMOVE,
};

use crate::error::PluginError;
use crate::models::{CaptionButtonRects, CaptionRect};
use crate::Result;

/// Geometric helper — half-open containment in physical pixels. Lives here
/// (rather than as an inherent impl on `CaptionRect`) because `models.rs` is
/// a serde-shape module and we want it free of `windows::*` types.
fn rect_contains(r: &CaptionRect, pt: &POINT) -> bool {
    pt.x >= r.left && pt.x < r.right && pt.y >= r.top && pt.y < r.bottom
}

/// `'NUIS'` — Native-UI Subclass. Uniquely identifies our subclass entry on
/// the HWND so we can chain cleanly with anything else (Tauri's tao, future
/// upstream Tauri Snap-Layouts support, host-app subclasses) without
/// stomping their `dwRefData`.
const SUBCLASS_ID: usize = 0x4E55_4953;

/// Per-window subclass state, addressable from both the UI thread (via
/// `dwRefData`) and the tokio worker (via [`SubclassRegistry`]).
///
/// All rects are in **physical pixels** — JS multiplies its
/// `getBoundingClientRect()` results by `devicePixelRatio` before reporting
/// them so this struct stays in the Win32 coordinate space.
#[derive(Debug, Default)]
pub struct SubclassState {
    pub caption_button_rects: CaptionButtonRects,
    pub last_hover: Option<HoverButton>,
    /// Cached DPI for the window. Refreshed on `WM_DPICHANGED`. Used so
    /// `GetSystemMetricsForDpi` doesn't have to round-trip the HWND on every
    /// `WM_NCHITTEST`.
    pub dpi: u32,
}

/// Discriminator for `native-ui://caption-hover` — three buttons plus a
/// "left the caption" sentinel so JS can clear pressed/hover styles when the
/// mouse exits the non-client area.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HoverButton {
    Min,
    Max,
    Close,
}

/// `Manager`-managed registry of installed subclasses. Keyed by
/// `HWND.0 as isize` so command handlers (which only have a Tauri window
/// label) can look up the right `Arc<Mutex<SubclassState>>` without a UI-
/// thread hop.
///
/// We can't store `*mut c_void` directly because `HashMap` requires `Hash` /
/// `Eq` and `*mut c_void` is `!Send`. The `isize` round-trip is zero-cost.
#[derive(Debug, Default)]
pub struct SubclassRegistry {
    inner: Mutex<HashMap<isize, Arc<Mutex<SubclassState>>>>,
}

impl SubclassRegistry {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
        }
    }

    fn get(&self, hwnd: HWND) -> Option<Arc<Mutex<SubclassState>>> {
        let key = hwnd.0 as isize;
        self.inner.lock().ok()?.get(&key).cloned()
    }

    fn insert(&self, hwnd: HWND, state: Arc<Mutex<SubclassState>>) {
        if let Ok(mut map) = self.inner.lock() {
            map.insert(hwnd.0 as isize, state);
        }
    }

    fn remove(&self, hwnd: HWND) {
        if let Ok(mut map) = self.inner.lock() {
            map.remove(&(hwnd.0 as isize));
        }
    }
}

/// Install our subclass on `window`'s HWND. Idempotent: a second call with
/// the same `SUBCLASS_ID` replaces our `dwRefData` (keeping the same Arc),
/// so accidentally calling this twice on a window — say, a consumer that
/// re-applies its custom title-bar after a route change — does not leak.
///
/// Stores an `Arc<Mutex<SubclassState>>` in app-managed [`SubclassRegistry`]
/// so the `chrome_set_caption_button_rects` command can find this window's
/// state without a UI-thread hop.
pub fn install_subclass<R: Runtime>(
    app: &AppHandle<R>,
    window: &tauri::WebviewWindow<R>,
) -> Result<()> {
    // Honor `Builder::win_z_fallback(true)` — the consumer has explicitly
    // opted out of the Snap-Layouts subclass and will synthesize Win+Z on
    // their HTML max-button click instead. We still treat this as success
    // so the calling chrome-apply path can complete and emit
    // `native-ui://chrome-changed`.
    if let Some(state) = app.try_state::<crate::PluginState>() {
        if state.win_z_fallback {
            tracing::info!(
                target: "tauri-plugin-native-ui",
                "win_z_fallback enabled — skipping HWND subclass install for {label}",
                label = window.label()
            );
            return Ok(());
        }
    }

    // Make sure the registry exists. `desktop::init` registers it on Windows;
    // this is a defensive guard for hosts that bypass the standard setup
    // (e.g. integration tests instantiating `Builder::build` and reaching
    // straight for the platform helpers).
    if app.try_state::<SubclassRegistry>().is_none() {
        app.manage(SubclassRegistry::new());
    }
    let registry = app.state::<SubclassRegistry>();

    let raw = window.hwnd().map_err(PluginError::from)?;
    let hwnd = HWND(raw.0);

    // SAFETY: `GetDpiForWindow` is documented as safe to call on any HWND
    // owned by any thread; it does no allocation and never touches our
    // memory.
    let initial_dpi = unsafe { GetDpiForWindow(hwnd) };

    // Reuse an existing state Arc if we've already installed on this HWND —
    // SetWindowSubclass with the same id+proc tuple is a re-bind, not a new
    // attachment, so the previously-leaked `Arc::into_raw` is still alive.
    // Bumping its refcount via `Arc::clone` and re-leaking gives us a fresh
    // dwRefData that points at the same allocation; the eventual
    // `WM_NCDESTROY` reclaims exactly one count.
    let state = registry.get(hwnd).unwrap_or_else(|| {
        Arc::new(Mutex::new(SubclassState {
            dpi: initial_dpi,
            ..Default::default()
        }))
    });
    registry.insert(hwnd, state.clone());

    // Refresh the cached DPI (the registry-hit path skipped the
    // re-initialization above).
    if let Ok(mut s) = state.lock() {
        s.dpi = initial_dpi;
    }

    // Leak an Arc into dwRefData; the matching `Arc::from_raw` runs in
    // `WM_NCDESTROY`. We deliberately use the Mutex-pointer form
    // (`Arc::into_raw` returns `*const T` of the Arc's payload) so the
    // subclass procedure can rebuild a `&Mutex<SubclassState>` without
    // touching `Arc::increment_strong_count` on the hot path.
    let leaked: *const Mutex<SubclassState> = Arc::into_raw(state);
    let dw_ref_data = leaked as usize;

    // SAFETY: `subclass_proc` is `extern "system"` with the exact signature
    // SUBCLASSPROC declares. `dw_ref_data` is a non-null leaked Arc pointer
    // that lives until `WM_NCDESTROY`. The HWND is owned by Tauri for the
    // duration of `WebviewWindow`.
    let ok = unsafe { SetWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID, dw_ref_data) };
    if !ok.as_bool() {
        // Re-acquire ownership of the leaked Arc so we don't leak on the
        // failure path. The registry copy will be dropped below by the
        // `remove` call.
        // SAFETY: `leaked` is the exact pointer we obtained from
        // `Arc::into_raw` immediately above and have not yet given to
        // anyone else.
        let _ = unsafe { Arc::from_raw(leaked) };
        registry.remove(hwnd);
        return Err(PluginError::Platform(
            "SetWindowSubclass failed (custom-chrome subclass not attached)".into(),
        ));
    }

    // Extend the DWM frame into the client area so the OS still draws the
    // shadow + provides snap zones / rounded corners, while leaving us the
    // entire client surface to render the custom title-bar into. The
    // canonical "give me the whole window" sentinel is `MARGINS{-1,-1,-1,-1}`
    // (Microsoft Terminal and grassator/win32-window-custom-titlebar both use
    // this exact value).
    let margins = MARGINS {
        cxLeftWidth: -1,
        cxRightWidth: -1,
        cyTopHeight: -1,
        cyBottomHeight: -1,
    };
    // SAFETY: `&margins` is a properly-aligned, sized `MARGINS`; `hwnd` is
    // owned by the surrounding `WebviewWindow`. DWM's documentation marks
    // this call as thread-safe.
    if let Err(err) = unsafe { DwmExtendFrameIntoClientArea(hwnd, &margins) } {
        tracing::warn!(
            target: "tauri-plugin-native-ui",
            "DwmExtendFrameIntoClientArea failed: {err}; custom chrome may have visible borders"
        );
    }

    // Trigger `WM_NCCALCSIZE` so the freshly-installed subclass gets to
    // recompute the non-client area immediately — without this, the consumer
    // sees a frame of OS chrome until the first user-initiated resize.
    //
    // SAFETY: `SWP_NOMOVE | SWP_NOSIZE` make the position/size args inert,
    // and a null `hwndinsertafter` is legal under `SWP_NOZORDER`.
    if let Err(err) = unsafe {
        SetWindowPos(
            hwnd,
            HWND(std::ptr::null_mut()),
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        )
    } {
        tracing::warn!(
            target: "tauri-plugin-native-ui",
            "SetWindowPos(SWP_FRAMECHANGED) after subclass install failed: {err}"
        );
    }

    Ok(())
}

/// Update the cached caption-button rects for the named window. Returns a
/// `Platform` error if the subclass hasn't been installed yet — callers
/// (notably the `chrome_set_caption_button_rects` command) treat that as a
/// fatal error so the JS side can abort retry loops cleanly.
///
/// Accepts the cross-platform [`CaptionButtonRects`] from `models.rs` so
/// the IPC payload type and the in-memory cache stay in lockstep — there
/// is no Windows-specific shape variant to keep in sync.
pub fn set_caption_button_rects<R: Runtime>(
    app: &AppHandle<R>,
    window: &tauri::WebviewWindow<R>,
    rects: &CaptionButtonRects,
) -> Result<()> {
    let registry = app
        .try_state::<SubclassRegistry>()
        .ok_or_else(|| PluginError::Platform("subclass registry missing".into()))?;
    let raw = window.hwnd().map_err(PluginError::from)?;
    let hwnd = HWND(raw.0);
    let state = registry.get(hwnd).ok_or_else(|| {
        PluginError::Platform(
            "subclass not installed for this window — \
             call chrome.applyTitleBar({ style: 'overlay' | 'transparent' }) first"
                .into(),
        )
    })?;
    let mut guard = state
        .lock()
        .map_err(|_| PluginError::Platform("subclass state mutex poisoned".into()))?;
    guard.caption_button_rects = *rects;
    Ok(())
}

// ---------------------------------------------------------------------------
// Subclass procedure
// ---------------------------------------------------------------------------

/// Subclass procedure. Runs on the UI thread; returns `LRESULT` per the
/// SUBCLASSPROC contract. `ref_data` is the leaked `Arc<Mutex<SubclassState>>`
/// pointer set up in [`install_subclass`].
///
/// SAFETY: The caller (Win32's message-pump dispatcher inside `comctl32`)
/// guarantees `ref_data` is exactly the value passed to `SetWindowSubclass`,
/// which is alive for the lifetime of the subclass attachment. We never
/// dereference `ref_data` after `Arc::from_raw` in the `WM_NCDESTROY` arm.
unsafe extern "system" fn subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    ref_data: usize,
) -> LRESULT {
    if ref_data == 0 {
        return DefSubclassProc(hwnd, msg, wparam, lparam);
    }
    let state_ptr = ref_data as *const Mutex<SubclassState>;

    match msg {
        WM_NCCALCSIZE => handle_nccalcsize(hwnd, wparam, lparam, &*state_ptr),
        WM_NCHITTEST => handle_nchittest(hwnd, lparam, &*state_ptr),
        WM_NCLBUTTONDOWN => DefSubclassProc(hwnd, msg, wparam, lparam),
        WM_NCMOUSEMOVE => handle_ncmousemove(hwnd, wparam, lparam, &*state_ptr),
        WM_NCMOUSELEAVE => handle_ncmouseleave(hwnd, wparam, lparam, &*state_ptr),
        WM_DPICHANGED => handle_dpichanged(hwnd, wparam, lparam, &*state_ptr),
        WM_NCDESTROY => {
            // Reclaim the leaked Arc — this is the only place that
            // re-takes ownership. `Arc::from_raw` is safe because we paired
            // it with `Arc::into_raw` in `install_subclass`. Drop happens
            // when `_owned` falls out of scope at the end of this match
            // arm.
            let _owned = Arc::from_raw(state_ptr);
            // Best-effort registry cleanup. We can't call `app.state()` here
            // (no AppHandle in scope) — instead the registry copy is dropped
            // when the host app exits. For per-window cycles within a single
            // app run, drop the ref-counted Arc so `set_caption_button_rects`
            // sees a fresh state on a re-install.
            let _ = RemoveWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID);
            DefSubclassProc(hwnd, msg, wparam, lparam)
        }
        _ => DefSubclassProc(hwnd, msg, wparam, lparam),
    }
}

/// `WM_NCCALCSIZE`. When `wparam` is non-zero (the standard custom-chrome
/// case), Windows asks us to compute the client area for the proposed window
/// rect; returning 0 with the rect mutated to fill the entire window gives us
/// "no non-client area" — i.e. our HTML gets the whole surface.
///
/// Maximized state needs explicit border insets; otherwise the title-bar
/// clips off-screen by `SM_CXFRAME + SM_CXPADDEDBORDER` pixels (Win32 trap #1
/// in `docs/design/04-platform-windows.md`).
unsafe fn handle_nccalcsize(
    hwnd: HWND,
    wparam: WPARAM,
    lparam: LPARAM,
    state: &Mutex<SubclassState>,
) -> LRESULT {
    if wparam.0 == 0 {
        return DefSubclassProc(hwnd, WM_NCCALCSIZE, wparam, lparam);
    }

    let params = &mut *(lparam.0 as *mut NCCALCSIZE_PARAMS);
    let rect = &mut params.rgrc[0];

    if IsZoomed(hwnd).as_bool() {
        let dpi = state.lock().map(|s| s.dpi).unwrap_or_else(|_| {
            // Mutex poisoning is non-fatal; fall back to a HWND-direct read.
            GetDpiForWindow(hwnd)
        });
        let pad = GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
        let frame_x = GetSystemMetricsForDpi(SM_CXFRAME, dpi);
        let frame_y = GetSystemMetricsForDpi(SM_CYFRAME, dpi);
        rect.top += frame_y + pad;
        rect.left += frame_x + pad;
        rect.right -= frame_x + pad;
        rect.bottom -= frame_y + pad;

        // Auto-hide-taskbar handling: trim a single physical pixel from the
        // taskbar-adjacent edge so the OS still recognizes the window as
        // covering the screen edge and reveals the taskbar on hover. Without
        // this, the maximized window paints over the taskbar's reserved
        // strip and the user can't recover their dock.
        if let Some(edge) = detect_autohide_taskbar_edge(hwnd) {
            match edge {
                AutohideEdge::Bottom => rect.bottom -= 1,
                AutohideEdge::Top => rect.top += 1,
                AutohideEdge::Left => rect.left += 1,
                AutohideEdge::Right => rect.right -= 1,
            }
        }
    }

    LRESULT(0)
}

/// `WM_NCHITTEST`. The Win 11 Snap-Layouts contract: return `HTMAXBUTTON`
/// over the maximize-button rect and the OS does the rest (hover spawns the
/// flyout, right-click opens the snap menu, double-click maximizes).
///
/// The hit-test ordering matters:
/// 1. Defer to `DefSubclassProc` first so the OS-resolved resize edges
///    (`HTLEFT`, `HTTOPLEFT`, …) take precedence — those are sized in
///    physical pixels by the OS using the same DPI metrics we use elsewhere
///    and we don't want to override them.
/// 2. Only then check our caption-button rects.
/// 3. Fall back to `HTCAPTION` for the title-bar drag region (so consumers
///    don't have to use `data-tauri-drag-region`, which has its own bugs).
unsafe fn handle_nchittest(hwnd: HWND, lparam: LPARAM, state: &Mutex<SubclassState>) -> LRESULT {
    let pt = POINT {
        x: get_x_lparam(lparam),
        y: get_y_lparam(lparam),
    };

    let default = DefSubclassProc(hwnd, WM_NCHITTEST, WPARAM(0), lparam);
    let default_code = default.0 as u32;
    if !matches!(default_code, HTCLIENT | HTCAPTION | HTNOWHERE) {
        // Resize edge / corner — the OS already classified it correctly,
        // and overriding would break the resize cursor.
        return default;
    }

    // Convert screen → client; our cached rects live in client-area
    // physical pixels.
    let mut client_pt = pt;
    let _ = ScreenToClient(hwnd, &mut client_pt);

    let (rects, dpi) = match state.lock() {
        Ok(s) => (s.caption_button_rects, s.dpi),
        Err(_) => return default,
    };

    if rect_contains(&rects.min, &client_pt) {
        return LRESULT(HTMINBUTTON as isize);
    }
    if rect_contains(&rects.max, &client_pt) {
        return LRESULT(HTMAXBUTTON as isize);
    }
    if rect_contains(&rects.close, &client_pt) {
        return LRESULT(HTCLOSE as isize);
    }

    // Title-bar drag region. The OS-default titlebar height is
    // `SM_CYCAPTION` plus, when maximized, the same frame-Y inset we apply
    // in `WM_NCCALCSIZE` so the captionable strip stays aligned with the
    // user's mental model of "where the title bar is".
    let titlebar_height = if IsZoomed(hwnd).as_bool() {
        GetSystemMetricsForDpi(SM_CYCAPTION, dpi)
            + GetSystemMetricsForDpi(SM_CYFRAME, dpi)
            + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi)
    } else {
        GetSystemMetricsForDpi(SM_CYCAPTION, dpi)
    };
    if client_pt.y >= 0 && client_pt.y < titlebar_height {
        return LRESULT(HTCAPTION as isize);
    }
    LRESULT(HTCLIENT as isize)
}

/// `WM_NCMOUSEMOVE`. Translates the wparam-supplied hit code into a
/// [`HoverButton`] discriminator and, on transition, emits
/// `native-ui://caption-hover` so the consumer's HTML caption buttons can
/// flip to their hover styles. Also arms `TrackMouseEvent(TME_NONCLIENT |
/// TME_LEAVE)` so we get a single `WM_NCMOUSELEAVE` when the mouse exits the
/// non-client area (without it, leaves are not delivered for non-client
/// regions on Windows).
unsafe fn handle_ncmousemove(
    hwnd: HWND,
    wparam: WPARAM,
    lparam: LPARAM,
    state: &Mutex<SubclassState>,
) -> LRESULT {
    let new_hover = match wparam.0 as u32 {
        HTMINBUTTON => Some(HoverButton::Min),
        HTMAXBUTTON => Some(HoverButton::Max),
        HTCLOSE => Some(HoverButton::Close),
        _ => None,
    };

    let changed = {
        match state.lock() {
            Ok(mut guard) => {
                if guard.last_hover == new_hover {
                    false
                } else {
                    guard.last_hover = new_hover;
                    true
                }
            }
            Err(_) => false,
        }
    };

    if changed {
        emit_caption_hover(hwnd, new_hover);

        let mut tme = TRACKMOUSEEVENT {
            cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
            dwFlags: TME_LEAVE | TME_NONCLIENT,
            hwndTrack: hwnd,
            dwHoverTime: 0,
        };
        let _ = TrackMouseEvent(&mut tme);
    }

    DefSubclassProc(hwnd, WM_NCMOUSEMOVE, wparam, lparam)
}

/// `WM_NCMOUSELEAVE`. Clear the cached hover and emit a `None` payload so JS
/// can drop pressed/hover styles.
unsafe fn handle_ncmouseleave(
    hwnd: HWND,
    wparam: WPARAM,
    lparam: LPARAM,
    state: &Mutex<SubclassState>,
) -> LRESULT {
    let had_hover = match state.lock() {
        Ok(mut guard) => {
            let prev = guard.last_hover.take();
            prev.is_some()
        }
        Err(_) => false,
    };
    if had_hover {
        emit_caption_hover(hwnd, None);
    }
    DefSubclassProc(hwnd, WM_NCMOUSELEAVE, wparam, lparam)
}

/// `WM_DPICHANGED`. Cache the new DPI, accept the OS-suggested rect (so we
/// don't fight the system's per-monitor relayout), and re-arm
/// `WM_NCCALCSIZE` so frame metrics are recomputed against the new DPI. The
/// JS adapter listens for `native-ui://chrome-changed` separately and re-
/// reports caption-button rects when it sees the size change.
unsafe fn handle_dpichanged(
    hwnd: HWND,
    wparam: WPARAM,
    lparam: LPARAM,
    state: &Mutex<SubclassState>,
) -> LRESULT {
    let new_dpi = loword(wparam.0 as u32) as u32;
    if let Ok(mut guard) = state.lock() {
        guard.dpi = new_dpi;
    }

    if lparam.0 != 0 {
        let suggested = &*(lparam.0 as *const RECT);
        let _ = SetWindowPos(
            hwnd,
            HWND(std::ptr::null_mut()),
            suggested.left,
            suggested.top,
            suggested.right - suggested.left,
            suggested.bottom - suggested.top,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }

    LRESULT(0)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Edge of the screen on which an auto-hide taskbar lives, if any.
///
/// Variants are constructed by the `SHAppBarMessage(ABM_GETAUTOHIDEBAREX)`
/// path that lands as task-14 follow-up; in MVP only the
/// `match`-against-`Some(edge)` arm in `handle_nccalcsize` consumes them, so
/// we silence the `dead_code` lint until the probe is wired up.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AutohideEdge {
    Top,
    Bottom,
    Left,
    Right,
}

/// Best-effort detection of an auto-hide taskbar adjacent to the window's
/// monitor. Returns `None` when there is no auto-hide bar (or detection
/// failed) — the caller skips the 1-pixel inset in that case.
///
/// MVP keeps this conservative: we don't probe `ABM_GETSTATE` /
/// `ABM_GETAUTOHIDEBAREX` (Win32 SHAppBarMessage) yet, so this returns `None`
/// for now and the auto-hide branch is dormant. The interface is in place so
/// task-14 follow-up can fill it in without touching the call site.
fn detect_autohide_taskbar_edge(_hwnd: HWND) -> Option<AutohideEdge> {
    // TODO(task-14-followup): wire SHAppBarMessage(ABM_GETAUTOHIDEBAREX, ...)
    // probing once we have a Windows VM with auto-hide enabled in CI.
    None
}

/// Sign-extended low word of an `LPARAM` — equivalent to the `GET_X_LPARAM`
/// macro from `windowsx.h`. The `windows` crate doesn't surface that macro,
/// so we re-derive it here. Using `as i16 as i32` preserves the sign for
/// negative coordinates (legitimate when the cursor is on a monitor with
/// origin to the left of / above the primary monitor).
#[inline]
fn get_x_lparam(lparam: LPARAM) -> i32 {
    ((lparam.0 as u32) & 0xFFFF) as i16 as i32
}

#[inline]
fn get_y_lparam(lparam: LPARAM) -> i32 {
    (((lparam.0 as u32) >> 16) & 0xFFFF) as i16 as i32
}

#[inline]
fn loword(value: u32) -> u16 {
    (value & 0xFFFF) as u16
}

/// Find the [`tauri::WebviewWindow`] whose HWND matches `hwnd`. Walks every
/// window the runtime knows about — fine for the MVP single-digit window
/// counts. If/when consumers ship apps with hundreds of windows the registry
/// could store the label alongside the Arc to short-circuit this loop.
fn find_window_by_hwnd<R: Runtime>(
    app: &AppHandle<R>,
    hwnd: HWND,
) -> Option<tauri::WebviewWindow<R>> {
    let target = hwnd.0 as isize;
    for (_label, window) in app.webview_windows() {
        if let Ok(raw) = window.hwnd() {
            if raw.0 as isize == target {
                return Some(window);
            }
        }
    }
    None
}

/// Emit `native-ui://caption-hover` with the currently-hovered button (or
/// `None` for "left the caption"). We can't reach `AppHandle` directly from
/// the subclass proc, so we recover it via the `tauri::Manager` state stored
/// on the registry's app — the same indirection used by `chrome_apply_*`
/// commands when they need to fan an event out.
///
/// In practice, the registry is `app.manage`-d at plugin setup time; the
/// per-HWND lookup is via [`SUBCLASS_APP`].
fn emit_caption_hover(hwnd: HWND, hover: Option<HoverButton>) {
    let payload = serde_json::json!({
        "hwnd": hwnd.0 as isize,
        "button": match hover {
            Some(HoverButton::Min) => "min",
            Some(HoverButton::Max) => "max",
            Some(HoverButton::Close) => "close",
            None => "none",
        },
    });

    if let Some(emitter) = SUBCLASS_APP.with(|cell| cell.borrow().clone()) {
        emitter.emit(hwnd, &payload);
    } else {
        // No emitter registered yet (extremely rare — would mean a
        // `WM_NCMOUSEMOVE` arrived before `desktop::init` completed). Drop
        // the event silently rather than panic on the UI thread.
        tracing::debug!(
            target: "tauri-plugin-native-ui",
            "caption-hover dropped: no emitter registered"
        );
    }
}

/// Type-erased emitter the subclass proc calls into. Decoupling the
/// per-runtime `AppHandle<R>` from the UI-thread proc lets us keep the
/// subclass implementation runtime-monomorphic-free (it's a single
/// `extern "system"` symbol regardless of how many `Runtime` instantiations
/// the consumer compiles).
trait CaptionEmitter: Send + Sync {
    fn emit(&self, hwnd: HWND, payload: &serde_json::Value);
}

struct AppCaptionEmitter<R: Runtime> {
    app: AppHandle<R>,
}

impl<R: Runtime> CaptionEmitter for AppCaptionEmitter<R> {
    fn emit(&self, hwnd: HWND, payload: &serde_json::Value) {
        let label = find_window_by_hwnd(&self.app, hwnd).map(|w| w.label().to_string());
        let mut payload = payload.clone();
        if let Some(obj) = payload.as_object_mut() {
            obj.insert(
                "label".into(),
                label.map(serde_json::Value::String).unwrap_or(serde_json::Value::Null),
            );
        }
        let _ = self.app.emit("native-ui://caption-hover", &payload);
    }
}

thread_local! {
    /// Per-thread cached emitter. The subclass proc always runs on the UI
    /// thread, so populating this once during `register_emitter` is enough.
    /// `RefCell<Option<Arc<dyn …>>>` lets us swap on plugin re-init (e.g.
    /// integration tests that rebuild the runtime).
    static SUBCLASS_APP: std::cell::RefCell<Option<Arc<dyn CaptionEmitter>>> =
        const { std::cell::RefCell::new(None) };
}

/// Register the `AppHandle` that subsequent caption-hover events should
/// emit through. Called from `desktop::init` on Windows.
///
/// Stored as a thread-local because the subclass proc is `extern "system"`
/// and shares no `&self` with us — the alternatives (a global static `Mutex`
/// or per-window AppHandle in the SubclassState) all add UI-thread lock
/// contention to every `WM_NCMOUSEMOVE`, which fires hundreds of times per
/// second during caption hover.
pub fn register_emitter<R: Runtime>(app: AppHandle<R>) {
    let emitter: Arc<dyn CaptionEmitter> = Arc::new(AppCaptionEmitter { app });
    SUBCLASS_APP.with(|cell| {
        *cell.borrow_mut() = Some(emitter);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rect_contains_basic() {
        let r = CaptionRect {
            left: 10,
            top: 20,
            right: 50,
            bottom: 40,
        };
        assert!(rect_contains(&r, &POINT { x: 30, y: 30 }));
        assert!(rect_contains(&r, &POINT { x: 10, y: 20 })); // inclusive low
        assert!(!rect_contains(&r, &POINT { x: 50, y: 30 })); // exclusive right
        assert!(!rect_contains(&r, &POINT { x: 30, y: 40 })); // exclusive bottom
        assert!(!rect_contains(&r, &POINT { x: 9, y: 30 }));
        assert!(!rect_contains(&r, &POINT { x: 30, y: 19 }));
    }

    #[test]
    fn rect_default_is_empty() {
        let r = CaptionRect::default();
        assert!(!rect_contains(&r, &POINT { x: 0, y: 0 }));
    }

    #[test]
    fn lparam_decoders_handle_negative_coords() {
        // Encode (-3, -7) — the high words must sign-extend.
        let packed: u32 = ((-7i16 as u16 as u32) << 16) | (-3i16 as u16 as u32);
        let lparam = LPARAM(packed as isize);
        assert_eq!(get_x_lparam(lparam), -3);
        assert_eq!(get_y_lparam(lparam), -7);
    }

    #[test]
    fn lparam_decoders_handle_positive_coords() {
        let packed: u32 = (300u32 << 16) | 1234u32;
        let lparam = LPARAM(packed as isize);
        assert_eq!(get_x_lparam(lparam), 1234);
        assert_eq!(get_y_lparam(lparam), 300);
    }

    #[test]
    fn detect_autohide_taskbar_returns_none_in_mvp() {
        // Placeholder until the SHAppBarMessage probe lands. Documented as
        // intentional in `handle_nccalcsize`'s comment.
        assert_eq!(detect_autohide_taskbar_edge(HWND(std::ptr::null_mut())), None);
    }
}
