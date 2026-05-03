// SPDX-License-Identifier: MIT OR Apache-2.0

//! macOS dynamic traffic-light re-positioning via `NSWindowDelegate`.
//!
//! macOS re-snaps the window's close / miniaturize / zoom buttons back to
//! `(0, 0)` on a number of transitions that the consumer cannot intercept
//! through Tauri's high-level config: `effectiveAppearance` change (light /
//! dark toggle), fullscreen exit, become-main, and certain resize events.
//! See Tauri Issues #14072 and #13790.
//!
//! This module installs a custom `NSWindowDelegate` per window that hears
//! those transitions and re-applies the consumer's configured
//! [`TrafficLightInset`]. Because consumers (and Tauri itself) may already
//! have an `NSWindowDelegate` installed, the previous delegate is captured
//! at install-time and forwarded to from each handler — we never silently
//! eat lifecycle callbacks.
//!
//! See `docs/design/03-platform-macos.md#dynamic-traffic-light-re-positioning`
//! and `docs/tasks/12-macos-traffic-light-delegate.md`.

use crate::models::TrafficLightInset;
use objc2::rc::{Retained, Weak};
use objc2::runtime::ProtocolObject;
use objc2::{define_class, msg_send, sel, DefinedClass, MainThreadOnly};
use objc2_app_kit::{NSWindow, NSWindowDelegate};
use objc2_foundation::{MainThreadMarker, NSNotification, NSObject, NSObjectProtocol};
use std::cell::Cell;
use std::collections::HashMap;
use std::sync::Mutex;

/// Per-window registry of installed traffic-light delegates.
///
/// Stored as Tauri-managed app state via `Manager::manage`. All access happens
/// from the AppKit main thread (the consumers all hop via
/// [`crate::with_main_thread`]); the inner [`Mutex`] is just so the type is
/// `Sync` for Tauri's `State<…>` container.
pub(crate) struct DelegateRegistry {
    inner: Mutex<HashMap<String, DelegateHolder>>,
}

impl DelegateRegistry {
    pub(crate) fn new() -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
        }
    }

    /// Look up an existing delegate for `label` and run `f` against it
    /// (main-thread-only; the caller is responsible for hopping). Returns
    /// `true` if a delegate was found.
    pub(crate) fn with_delegate<F: FnOnce(&TrafficLightDelegate)>(
        &self,
        label: &str,
        f: F,
    ) -> bool {
        let guard = match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if let Some(holder) = guard.get(label) {
            f(&holder.delegate);
            true
        } else {
            false
        }
    }

    /// Iterate every installed delegate, calling `f` on each. Used by the
    /// theme-changed observer to re-apply traffic-light positions on every
    /// known window after `effectiveAppearance` flips.
    pub(crate) fn for_each<F: FnMut(&TrafficLightDelegate)>(&self, mut f: F) {
        let guard = match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        for holder in guard.values() {
            f(&holder.delegate);
        }
    }

    fn insert(&self, label: String, delegate: Retained<TrafficLightDelegate>) {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.insert(label, DelegateHolder { delegate });
    }

    fn remove(&self, label: &str) -> Option<Retained<TrafficLightDelegate>> {
        let mut guard = match self.inner.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.remove(label).map(|h| h.delegate)
    }
}

/// Send/Sync wrapper around the (otherwise main-thread-only) [`Retained`] so
/// the registry can live inside Tauri's `State<…>`.
struct DelegateHolder {
    delegate: Retained<TrafficLightDelegate>,
}

// SAFETY: every method that dereferences `delegate` is invoked from the AppKit
// main thread (consumers in `apply_titlebar` / theme observer / window-close
// hook all hop via `crate::with_main_thread`). The [`Mutex`] prevents data
// races on the [`HashMap`]; this wrapper guarantees the held [`Retained`] is
// never sent across threads in a way that would deref it off-main.
unsafe impl Send for DelegateHolder {}
unsafe impl Sync for DelegateHolder {}

/// Instance variables for [`TrafficLightDelegate`].
pub(crate) struct DelegateIvars {
    /// Weak ref to break the retain cycle (delegate holds window → window
    /// would hold delegate strongly via its ivar). On a closed window the
    /// `Weak::load()` returns `None` and the handlers no-op gracefully.
    window: Weak<NSWindow>,
    /// Active inset. `Cell` lets `update_inset` / `force_reposition` mutate
    /// without `&mut self` (delegate methods receive `&self`). `None` means
    /// "leave AppKit's default position alone" — used as a transitional state
    /// when the consumer downgrades `style: 'overlay'` back to
    /// `style: 'native'` without removing the delegate entirely.
    inset: Cell<Option<TrafficLightInset>>,
    /// The delegate that was installed on the window before us, captured at
    /// install time. Each handler forwards to this after re-positioning so we
    /// don't break Tauri-installed lifecycle callbacks (e.g. window-close
    /// teardown).
    previous_delegate: Option<Retained<ProtocolObject<dyn NSWindowDelegate>>>,
}

define_class!(
    /// Custom `NSWindowDelegate` that re-positions traffic lights on every
    /// transition that AppKit otherwise resets. See module docs.
    ///
    /// SAFETY:
    /// - Inherits `NSObject`, no subclassing requirements.
    /// - `MainThreadOnly`: matches the `NSWindowDelegate` protocol contract.
    /// - Does not implement `Drop` — the [`Retained`] in the registry is the
    ///   sole strong owner; when removed (window close) the standard refcount
    ///   teardown applies and AppKit clears the window's `weak` delegate slot
    ///   automatically.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "NativeUiTrafficLightDelegate"]
    #[ivars = DelegateIvars]
    pub(crate) struct TrafficLightDelegate;

    unsafe impl NSObjectProtocol for TrafficLightDelegate {}

    unsafe impl NSWindowDelegate for TrafficLightDelegate {
        #[unsafe(method(windowDidExitFullScreen:))]
        fn window_did_exit_full_screen(&self, n: &NSNotification) {
            self.reposition();
            self.forward_did_exit_full_screen(n);
        }

        #[unsafe(method(windowDidBecomeMain:))]
        fn window_did_become_main(&self, n: &NSNotification) {
            self.reposition();
            self.forward_did_become_main(n);
        }

        #[unsafe(method(windowDidBecomeKey:))]
        fn window_did_become_key(&self, n: &NSNotification) {
            self.reposition();
            self.forward_did_become_key(n);
        }

        #[unsafe(method(windowDidResize:))]
        fn window_did_resize(&self, n: &NSNotification) {
            self.reposition();
            self.forward_did_resize(n);
        }

        #[unsafe(method(windowDidEndLiveResize:))]
        fn window_did_end_live_resize(&self, n: &NSNotification) {
            self.reposition();
            self.forward_did_end_live_resize(n);
        }
    }
);

impl TrafficLightDelegate {
    /// Allocate, initialize, and install a new delegate on `window`,
    /// capturing the previous delegate (if any) for forwarding. Returns the
    /// retained handle so the caller can park it in the registry.
    pub(crate) fn install(
        window: &NSWindow,
        inset: Option<TrafficLightInset>,
        mtm: MainThreadMarker,
    ) -> Retained<Self> {
        let previous_delegate = window.delegate();
        let ivars = DelegateIvars {
            window: Weak::new(window),
            inset: Cell::new(inset),
            previous_delegate,
        };
        let this = Self::alloc(mtm).set_ivars(ivars);
        // SAFETY: `NSObject`'s `init` selector takes no arguments and returns
        // a retained `Self`. The ivars are populated above before `init` runs.
        let this: Retained<Self> = unsafe { msg_send![super(this), init] };
        // `setDelegate:` is a `pub fn` in the binding so the call itself is
        // safe; `NSWindow` is `MainThreadOnly` so by the time we reach this
        // line we are guaranteed to be on the AppKit main thread (the type
        // system enforces it). The delegate slot is a *weak* property, so the
        // caller (registry) is responsible for keeping a strong reference
        // alive.
        window.setDelegate(Some(ProtocolObject::from_ref(&*this)));
        // Apply the initial inset immediately so the first paint matches the
        // configured position even before the first lifecycle event fires.
        if inset.is_some() {
            this.reposition();
        }
        this
    }

    /// Re-apply the current inset right now. Used by the theme observer so
    /// the close / miniaturize / zoom buttons survive light/dark toggles.
    pub(crate) fn force_reposition(&self) {
        self.reposition();
    }

    /// Update the cached inset and re-apply. Pass `None` to stop overriding
    /// AppKit's default position (the delegate stays installed so we still
    /// hear future transitions, but `reposition` becomes a no-op).
    pub(crate) fn update_inset(&self, inset: Option<TrafficLightInset>) {
        self.ivars().inset.set(inset);
        self.reposition();
    }

    fn reposition(&self) {
        let Some(window) = self.ivars().window.load() else {
            // Window closed mid-transition — see `Edge cases` in
            // docs/tasks/12-macos-traffic-light-delegate.md.
            return;
        };
        let Some(inset) = self.ivars().inset.get() else {
            return;
        };
        // SAFETY: delegate methods on an `NSWindowDelegate` only fire on the
        // AppKit main thread, so the `MainThreadOnly` invariant of the
        // `reposition_traffic_lights` helper holds. `Weak::load` returned a
        // live retained ref so the deref is sound.
        unsafe {
            super::macos::reposition_traffic_lights(&window, inset);
        }
    }

    fn forward_did_exit_full_screen(&self, n: &NSNotification) {
        if let Some(prev) = &self.ivars().previous_delegate {
            // The protocol method is `#[optional]`, so dispatching blindly
            // would raise an Objective-C "doesNotRecognizeSelector" if the
            // previous delegate doesn't implement it. Gate on
            // `respondsToSelector:` first.
            if prev.respondsToSelector(sel!(windowDidExitFullScreen:)) {
                // SAFETY: signature matches the protocol declaration.
                unsafe { let _: () = msg_send![prev, windowDidExitFullScreen: n]; }
            }
        }
    }

    fn forward_did_become_main(&self, n: &NSNotification) {
        if let Some(prev) = &self.ivars().previous_delegate {
            if prev.respondsToSelector(sel!(windowDidBecomeMain:)) {
                // SAFETY: signature matches the protocol declaration.
                unsafe { let _: () = msg_send![prev, windowDidBecomeMain: n]; }
            }
        }
    }

    fn forward_did_become_key(&self, n: &NSNotification) {
        if let Some(prev) = &self.ivars().previous_delegate {
            if prev.respondsToSelector(sel!(windowDidBecomeKey:)) {
                // SAFETY: signature matches the protocol declaration.
                unsafe { let _: () = msg_send![prev, windowDidBecomeKey: n]; }
            }
        }
    }

    fn forward_did_resize(&self, n: &NSNotification) {
        if let Some(prev) = &self.ivars().previous_delegate {
            if prev.respondsToSelector(sel!(windowDidResize:)) {
                // SAFETY: signature matches the protocol declaration.
                unsafe { let _: () = msg_send![prev, windowDidResize: n]; }
            }
        }
    }

    fn forward_did_end_live_resize(&self, n: &NSNotification) {
        if let Some(prev) = &self.ivars().previous_delegate {
            if prev.respondsToSelector(sel!(windowDidEndLiveResize:)) {
                // SAFETY: signature matches the protocol declaration.
                unsafe { let _: () = msg_send![prev, windowDidEndLiveResize: n]; }
            }
        }
    }
}

/// Install (or update) a delegate for the given Tauri webview window.
///
/// Idempotent: re-applying with the same inset is a cheap no-op; re-applying
/// with a new inset just mutates the existing delegate's `Cell`.
///
/// Must be called from the AppKit main thread.
pub(crate) fn install_or_update<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    window: &NSWindow,
    label: &str,
    inset: Option<TrafficLightInset>,
    mtm: MainThreadMarker,
) {
    use tauri::Manager;

    let registry = match app.try_state::<DelegateRegistry>() {
        Some(r) => r,
        None => {
            // Plugin setup didn't run yet — extremely unusual since
            // `apply_titlebar` is reachable only via a registered command,
            // but defensive logging beats a panic.
            tracing::warn!(
                target: "tauri-plugin-native-ui",
                "DelegateRegistry not managed; traffic-light delegate not installed",
            );
            return;
        }
    };

    let updated = registry.with_delegate(label, |delegate| {
        delegate.update_inset(inset);
    });
    if updated {
        return;
    }

    let delegate = TrafficLightDelegate::install(window, inset, mtm);
    registry.insert(label.to_owned(), delegate);

    // Wire up window-close cleanup so the registry doesn't accumulate dead
    // entries as windows open and close. We hop to the main thread before
    // touching the registry; `app.run_on_main_thread` is fire-and-forget,
    // which is fine here since we only need the cleanup to happen eventually.
    if let Some(webview_window) = app.get_webview_window(label) {
        let label_owned = label.to_owned();
        let app_handle = app.clone();
        webview_window.on_window_event(move |event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                let label_owned = label_owned.clone();
                let app_handle = app_handle.clone();
                let app_handle_inner = app_handle.clone();
                let _ = app_handle.run_on_main_thread(move || {
                    if let Some(registry) = app_handle_inner.try_state::<DelegateRegistry>() {
                        let _ = registry.remove(&label_owned);
                    }
                });
            }
        });
    }
}
