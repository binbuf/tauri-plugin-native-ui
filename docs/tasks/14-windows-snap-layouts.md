---
status: complete
phase: chrome
depends-on: ["10", "13"]
implements:
  - ../design/04-platform-windows.md
  - ../design/14-risks.md
estimated-effort: one full month
---

# 14 — Win 11 Snap Layouts via HWND subclass

## Goal

The boss fight. Implement the Windows HWND subclass that:

1. Returns `HTMAXBUTTON` from `WM_NCHITTEST` over the maximize button so Win 11's Snap Layouts flyout appears on hover.
2. Handles `WM_NCCALCSIZE` correctly so the client area covers the full window in custom-chrome mode (with proper maximized-state border insets, taskbar awareness, and DPI handling).
3. Emits `native-ui://caption-hover` events so HTML caption buttons can show pressed/hover states.
4. Implements `chrome.setCaptionButtonRects` for JS to report current button rectangles.

This is the largest engineering risk in MVP. Allocate **one full month** (per [Risk 1](../design/14-risks.md#risk-1--win-11-snap-layouts-is-the-largest-engineering-risk)).

## Steps

1. **Per-window subclass state**
   `src/platform/windows_subclass.rs`:
   ```rust
   #[derive(Debug, Default)]
   pub struct SubclassState {
       pub caption_button_rects: CaptionButtonRects,    // physical pixels
       pub last_hover: Option<HoverButton>,
       pub dpi: u32,
   }

   #[derive(Debug, Clone, Copy, Default)]
   pub struct CaptionButtonRects {
       pub min: Rect,
       pub max: Rect,
       pub close: Rect,
   }

   #[derive(Debug, Clone, Copy, Default)]
   pub struct Rect {
       pub left: i32, pub top: i32, pub right: i32, pub bottom: i32,
   }

   #[derive(Debug, Clone, Copy)]
   pub enum HoverButton { Min, Max, Close }
   ```

   The state is stored per-HWND via `SetWindowSubclass`'s `dwRefData` parameter, pointing to a `Box<SubclassState>` we own.

2. **Subclass install**
   ```rust
   const SUBCLASS_ID: usize = 0x4e554953;  // 'NUIS'

   pub fn install_subclass<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>) -> Result<()> {
       let hwnd = HWND(window.hwnd().map_err(PluginError::from)?.0);
       let state = Box::new(SubclassState { dpi: unsafe { GetDpiForWindow(hwnd) }, ..Default::default() });
       let state_ptr = Box::into_raw(state) as usize;

       unsafe {
           SetWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID, state_ptr)
       }.ok().ok_or(PluginError::Platform("SetWindowSubclass failed".into()))?;

       // DwmExtendFrameIntoClientArea so the OS still gives us shadow + snap zones.
       let margins = MARGINS { cxLeftWidth: -1, cxRightWidth: -1, cyTopHeight: -1, cyBottomHeight: -1 };
       unsafe { DwmExtendFrameIntoClientArea(hwnd, &margins)? };

       // Trigger a frame change so WM_NCCALCSIZE fires.
       unsafe {
           SetWindowPos(hwnd, None, 0, 0, 0, 0,
               SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)?;
       }
       Ok(())
   }
   ```

3. **Subclass procedure**
   ```rust
   unsafe extern "system" fn subclass_proc(
       hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM,
       _id: usize, ref_data: usize,
   ) -> LRESULT {
       let state = &mut *(ref_data as *mut SubclassState);

       match msg {
           WM_NCCALCSIZE => handle_nccalcsize(hwnd, wparam, lparam, state),
           WM_NCHITTEST  => handle_nchittest(hwnd, lparam, state),
           WM_NCLBUTTONDOWN => handle_nclbuttondown(hwnd, wparam, lparam, state),
           WM_NCMOUSEMOVE => handle_ncmousemove(hwnd, wparam, lparam, state),
           WM_NCMOUSELEAVE => handle_ncmouseleave(hwnd, state),
           WM_DPICHANGED  => handle_dpichanged(hwnd, wparam, lparam, state),
           WM_NCDESTROY  => {
               // Free our state.
               drop(Box::from_raw(state as *mut _));
               RemoveWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID).ok();
               DefSubclassProc(hwnd, msg, wparam, lparam)
           }
           _ => DefSubclassProc(hwnd, msg, wparam, lparam),
       }
   }
   ```

4. **`WM_NCCALCSIZE`**
   ```rust
   unsafe fn handle_nccalcsize(hwnd: HWND, wparam: WPARAM, lparam: LPARAM, state: &SubclassState) -> LRESULT {
       if wparam.0 == 0 { return DefSubclassProc(hwnd, WM_NCCALCSIZE, wparam, lparam); }
       let params = &mut *(lparam.0 as *mut NCCALCSIZE_PARAMS);
       let rect = &mut params.rgrc[0];

       if IsZoomed(hwnd).as_bool() {
           let dpi = state.dpi;
           let pad = GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
           let frame_x = GetSystemMetricsForDpi(SM_CXFRAME, dpi);
           let frame_y = GetSystemMetricsForDpi(SM_CYFRAME, dpi);
           rect.top    += frame_y + pad;
           rect.left   += frame_x + pad;
           rect.right  -= frame_x + pad;
           rect.bottom -= frame_y + pad;

           // Auto-hide taskbar handling (per design doc).
           if let Some(autohide) = detect_autohide_taskbar() {
               match autohide.edge {
                   Edge::Bottom => rect.bottom -= 1,
                   Edge::Top    => rect.top    += 1,
                   Edge::Left   => rect.left   += 1,
                   Edge::Right  => rect.right  -= 1,
               }
           }
       }
       LRESULT(0)
   }
   ```

5. **`WM_NCHITTEST`**
   ```rust
   unsafe fn handle_nchittest(hwnd: HWND, lparam: LPARAM, state: &SubclassState) -> LRESULT {
       let pt = POINT { x: GET_X_LPARAM(lparam), y: GET_Y_LPARAM(lparam) };
       // First, defer to the OS for resize edges & system corners.
       let default = DefSubclassProc(hwnd, WM_NCHITTEST, WPARAM(0), lparam);
       if !matches!(default.0 as i32, HTCLIENT | HTCAPTION | HTNOWHERE) {
           return default; // HTLEFT, HTRIGHT, HTTOPLEFT, etc. — let OS handle resize
       }

       // Convert to client coords for our caption-button rects (which JS reports in physical pixels).
       let mut client_pt = pt;
       ScreenToClient(hwnd, &mut client_pt).ok();

       if rect_contains(&state.caption_button_rects.min,   &client_pt) { return LRESULT(HTMINBUTTON as _); }
       if rect_contains(&state.caption_button_rects.max,   &client_pt) { return LRESULT(HTMAXBUTTON as _); }
       if rect_contains(&state.caption_button_rects.close, &client_pt) { return LRESULT(HTCLOSE as _); }

       // Otherwise: client area or caption (drag).
       let titlebar_height = if IsZoomed(hwnd).as_bool() {
           GetSystemMetricsForDpi(SM_CYCAPTION, state.dpi)
               + GetSystemMetricsForDpi(SM_CYFRAME, state.dpi)
               + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, state.dpi)
       } else {
           GetSystemMetricsForDpi(SM_CYCAPTION, state.dpi)
       };
       if client_pt.y < titlebar_height { return LRESULT(HTCAPTION as _); }
       LRESULT(HTCLIENT as _)
   }
   ```

6. **`WM_NCMOUSEMOVE` / `WM_NCMOUSELEAVE`**
   Translate the hit-tested `wparam` into a `HoverButton` and emit `native-ui://caption-hover`:
   ```rust
   unsafe fn handle_ncmousemove(hwnd: HWND, wparam: WPARAM, lparam: LPARAM, state: &mut SubclassState) -> LRESULT {
       let new_hover = match wparam.0 as i32 {
           HTMINBUTTON => Some(HoverButton::Min),
           HTMAXBUTTON => Some(HoverButton::Max),
           HTCLOSE     => Some(HoverButton::Close),
           _ => None,
       };
       if state.last_hover != new_hover {
           state.last_hover = new_hover;
           emit_caption_hover(hwnd, new_hover, "hover");
           // Track mouse-leave for cleanup.
           let mut tme = TRACKMOUSEEVENT { cbSize: size_of::<_>() as u32, dwFlags: TME_LEAVE | TME_NONCLIENT, hwndTrack: hwnd, dwHoverTime: 0 };
           let _ = TrackMouseEvent(&mut tme);
       }
       DefSubclassProc(hwnd, WM_NCMOUSEMOVE, wparam, lparam)
   }
   ```

7. **`WM_NCLBUTTONDOWN`**
   For `HTMAXBUTTON` we let `DefSubclassProc` handle: this gives the user double-click-maximize, right-click-shows-snap-menu, and the standard hover behavior. Return `0` to consume only for our HTML close button if we want a custom close animation; otherwise pass through.

8. **`WM_DPICHANGED`**
   ```rust
   unsafe fn handle_dpichanged(hwnd: HWND, wparam: WPARAM, lparam: LPARAM, state: &mut SubclassState) -> LRESULT {
       state.dpi = LOWORD(wparam.0 as u32) as u32;
       // The new suggested rect is in *lparam.
       let suggested = &*(lparam.0 as *const RECT);
       SetWindowPos(hwnd, None, suggested.left, suggested.top,
           suggested.right - suggested.left, suggested.bottom - suggested.top,
           SWP_NOZORDER | SWP_NOACTIVATE).ok();
       // Notify JS so it re-emits caption-button rects.
       emit_dpi_changed(hwnd, state.dpi);
       LRESULT(0)
   }
   ```

9. **`chrome_set_caption_button_rects` command**
   ```rust
   #[tauri::command]
   pub async fn chrome_set_caption_button_rects<R: Runtime>(
       app: AppHandle<R>,
       rects: CaptionButtonRectsPayload,
   ) -> Result<()> {
       let label = rects.label.clone().unwrap_or_else(|| "main".into());
       let window = app.get_webview_window(&label).ok_or(PluginError::WindowNotFound(label))?;
       platform::set_caption_button_rects(&window, rects)?;
       Ok(())
   }
   ```

   On Windows, looks up the window's `SubclassState` and updates the rects. On macOS/Linux: no-op.

10. **JS-side rect reporting**
    The React adapter's `<CaptionButton>` (from [task 13](./13-custom-chrome-components.md)) measures its DOM rect on layout and DPI changes:
    ```tsx
    useEffect(() => {
      function reportRects() {
        const min = minRef.current?.getBoundingClientRect();
        const max = maxRef.current?.getBoundingClientRect();
        const close = closeRef.current?.getBoundingClientRect();
        if (min && max && close) {
          chromeSetCaptionButtonRects({
            min:   toPhysical(min),
            max:   toPhysical(max),
            close: toPhysical(close),
          });
        }
      }
      reportRects();
      window.addEventListener("resize", reportRects);
      const ro = new ResizeObserver(reportRects);
      [minRef, maxRef, closeRef].forEach(r => r.current && ro.observe(r.current));
      return () => { window.removeEventListener("resize", reportRects); ro.disconnect(); };
    }, []);
    ```

    `toPhysical` multiplies by `window.devicePixelRatio` to get physical pixels (which Win32 API expects).

11. **Win+Z fallback (feature flag)**
    For consumers who don't enable subclass mode (advanced opt-out), provide a Win+Z keystroke synthesizer on max-button click. Behind a `Builder::win_z_fallback(true)` flag. Default: full subclass.

12. **Tests**
    - Manual Win 11 22H2+ test: hover the maximize button, Snap flyout appears within 500ms.
    - Manual: maximize the window, the titlebar should not clip off-screen.
    - Manual: switch DPI between monitors at 100% / 125% / 150% / 200% — caption buttons remain correctly aligned.
    - Manual: high-contrast mode — caption buttons render with `ButtonFace` background.
    - Rust unit tests for `rect_contains`, `detect_autohide_taskbar`.

## Acceptance criteria

- [ ] On Win 11 22H2+, hovering the maximize button shows the Snap Layouts flyout within 500ms.
- [ ] Right-clicking the maximize button shows the snap menu (handled by `DefSubclassProc` for HTMAXBUTTON).
- [ ] Maximizing the window does not clip the titlebar off-screen.
- [ ] Auto-hide taskbar (Settings → Personalization → Taskbar → Auto-hide) reveals correctly when the window is maximized.
- [ ] DPI changes (drag window between 100% and 200% monitors) re-compute frame metrics and caption-button rects.
- [ ] `native-ui://caption-hover` events fire correctly on `WM_NCMOUSEMOVE` / `WM_NCMOUSELEAVE`.
- [ ] `chrome_set_caption_button_rects` correctly stores rects in subclass state.
- [ ] No memory leaks across window-create / window-destroy cycles (verified by allocator instrumentation in a debug build).
- [ ] If the consumer's `tauri.conf.json` has `decorations: true`, the subclass install is a no-op (we don't break native chrome).
- [ ] `cargo clippy --workspace -- -D warnings` passes on Windows.

## Out of scope

- Win 10 22H2 — Snap Layouts didn't exist on Win 10. The subclass installs but `WM_NCHITTEST → HTMAXBUTTON` produces no flyout (the OS doesn't have the feature).
- Touchscreen drag — Tauri Issue #4746, no mitigation in MVP.
- Drag-when-unfocused — Tauri Issues #4316, #11605, no mitigation in MVP.
- Acrylic during resize — disable Acrylic during live resize (defer to v1.x).

## Notes

- Reference: `microsoft/terminal#9443` and `grassator/win32-window-custom-titlebar` for canonical wndproc implementations.
- The subclass approach (vs. window-procedure replacement) is preferred because Tauri's tao installs its own wndproc; subclass chains cleanly via `SetWindowSubclass`.
- `WS_OVERLAPPEDWINDOW` styles must remain on the HWND so the OS still provides snap zones, drop shadows, rounded corners, and snap animations. Don't remove them.
- Per [Risk 9](../design/14-risks.md#risk-9--tauri-core-absorbs-your-features), if Tauri 2.7+ ships first-class Snap Layouts, replace this subclass with the new API (keep the JS surface stable).
