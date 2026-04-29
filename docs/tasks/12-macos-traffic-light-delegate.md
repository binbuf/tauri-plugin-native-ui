---
status: complete
phase: chrome
depends-on: ["09"]
implements:
  - ../design/03-platform-macos.md
---

# 12 — macOS dynamic traffic-light re-positioning

## Goal

Install an `NSWindowDelegate` that re-positions traffic lights on theme change, fullscreen exit, become-main, and resize. Without this, traffic lights re-snap to (0, 0) on those transitions (Tauri Issues #14072, #13790).

## Steps

1. **Define the observer/delegate class via `objc2::define_class!`**
   `src/platform/macos_delegate.rs`:
   ```rust
   use objc2::{define_class, AllocAnyThread, MainThreadOnly};
   use objc2::rc::{Retained, Weak};
   use objc2_app_kit::{NSWindow, NSWindowDelegate};
   use objc2_foundation::{NSObject, NSObjectProtocol, NSNotification};

   pub struct DelegateIvars {
       window: Weak<NSWindow>,
       inset: TrafficLightInset,
       /// Pointer to the *previous* delegate, if any, so we can chain.
       previous_delegate: Option<Retained<ProtocolObject<dyn NSWindowDelegate>>>,
   }

   define_class!(
       #[unsafe(super(NSObject))]
       #[name = "NativeUiTrafficLightDelegate"]
       #[ivars = DelegateIvars]
       pub struct TrafficLightDelegate;

       unsafe impl NSObjectProtocol for TrafficLightDelegate {}

       unsafe impl NSWindowDelegate for TrafficLightDelegate {
           #[unsafe(method(windowDidExitFullScreen:))]
           fn window_did_exit_full_screen(&self, n: &NSNotification) {
               self.reposition();
               self.forward_to_previous(sel!(windowDidExitFullScreen:), n);
           }

           #[unsafe(method(windowDidBecomeMain:))]
           fn window_did_become_main(&self, n: &NSNotification) {
               self.reposition();
               self.forward_to_previous(sel!(windowDidBecomeMain:), n);
           }

           #[unsafe(method(windowDidResize:))]
           fn window_did_resize(&self, n: &NSNotification) {
               self.reposition();
               self.forward_to_previous(sel!(windowDidResize:), n);
           }

           #[unsafe(method(windowDidEndLiveResize:))]
           fn window_did_end_live_resize(&self, n: &NSNotification) {
               self.reposition();
               self.forward_to_previous(sel!(windowDidEndLiveResize:), n);
           }
       }
   );

   impl TrafficLightDelegate {
       pub fn install(window: &NSWindow, inset: TrafficLightInset, mtm: MainThreadMarker) -> Retained<Self> {
           let prev = unsafe { window.delegate() };
           let ivars = DelegateIvars {
               window: Weak::from_strong(unsafe { Retained::retain(window).unwrap() }),
               inset,
               previous_delegate: prev,
           };
           let this = unsafe { Self::alloc(mtm).set_ivars(ivars) };
           let this = unsafe { msg_send_id![super(this), init] };
           unsafe { window.setDelegate(Some(ProtocolObject::from_ref(&*this))) };
           this
       }

       fn reposition(&self) {
           let Some(window) = self.ivars().window.load() else { return };
           let inset = self.ivars().inset;
           super::reposition_traffic_lights(&window, inset);
       }

       fn forward_to_previous(&self, sel: Sel, notification: &NSNotification) {
           if let Some(prev) = &self.ivars().previous_delegate {
               unsafe {
                   if prev.respondsToSelector(sel) {
                       msg_send![prev, performSelector: sel with: notification];
                   }
               }
           }
       }
   }
   ```

2. **`apply_titlebar` integration**
   When `apply_titlebar` is called with `style: 'overlay'` *or* with a non-default `inset`, install (or update) the delegate:
   ```rust
   pub fn apply_titlebar<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       opts: &TitleBarOptions,
   ) -> Result<TitleBarApplied> {
       // ... existing apply logic ...
       if let Some(inset) = opts.inset {
           install_or_update_delegate(window, inset)?;
       }
       Ok(applied)
   }

   fn install_or_update_delegate<R: tauri::Runtime>(
       window: &tauri::WebviewWindow<R>,
       inset: TrafficLightInset,
   ) -> Result<()> {
       // Look up an existing delegate (we keep them in a registry on AppHandle state).
       // If exists: update inset. If not: install fresh.
       Ok(())
   }
   ```

3. **Delegate registry**
   Store installed delegates in `Manager::manage<DelegateRegistry>()` — one delegate per window label. On window close, drop the registry entry.

4. **`effectiveAppearanceDidChange` (theme changes)**
   Add this method to the delegate. macOS's `effectiveAppearanceDidChange` is on `NSWindow` itself, but we can observe it via key-value observation (KVO) instead. Simpler: in [task 06](./06-signal-subscriptions.md)'s theme-changed observer, also call `reposition_traffic_lights` for every window with a registered delegate.

5. **Edge cases**
   - **Window closed mid-transition**: `Weak<NSWindow>::load()` returns `None` and `reposition` is a no-op.
   - **Multiple windows**: Each gets its own delegate; insets are per-window.
   - **`style: 'transparent'` (borderless)**: No traffic lights exist; delegate is not installed.
   - **`inset: None` after previous `inset: Some(...)`**: Delegate stays installed but uses the AppKit default position. Add `update_inset(None)` path.

6. **Tests**
   Manual test on macOS:
   1. Build kitchen-sink with `chrome: 'custom'` and `inset: { x: 19, y: 24 }`.
   2. Toggle dark mode → traffic lights stay at (19, 24).
   3. Enter and exit fullscreen → traffic lights stay at (19, 24).
   4. Resize the window → traffic lights stay at (19, 24).
   5. Click another window then back → traffic lights stay at (19, 24).

   Automated assertion is hard here (requires accessing AppKit from a test harness on a real macOS runner). Document the manual protocol in `docs/site/contributing/manual-tests.md`.

## Acceptance criteria

- [ ] Traffic lights stay at the configured inset across theme change, fullscreen exit, window resize, and become-main.
- [ ] Multi-window apps with different insets per window work correctly (each window has its own delegate).
- [ ] Window close cleans up the delegate (no leaked observers, no panics).
- [ ] If the consumer's app already had an `NSWindowDelegate`, our delegate forwards calls to it (we don't break consumer-installed delegates).
- [ ] `cargo clippy --workspace -- -D warnings` passes on macOS.

## Out of scope

- KVO-based observation (we use the delegate forwarding pattern instead).
- Traffic-light visibility hide/show (e.g., during fullscreen). Tauri's overlay style handles this; we just re-position.

## Notes

- Forwarding to the previous delegate is critical — `tauri::WebviewWindow` may install its own delegate for window-lifecycle events. Stomping on it without forwarding breaks Tauri.
- `Weak::from_strong` requires retaining first; the alternative is `Weak::new` from a strong reference.
- The delegate must not retain the window (cycle) — that's why we use `Weak`.
- Reference: `tauri-plugin-trafficlights-positioner` for prior art (CC0 license; can absorb pattern with attribution).
