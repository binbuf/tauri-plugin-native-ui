---
status: draft
---

# 04 — Platform: Windows

## Versions targeted

| OS                       | Status              | Notes                                                       |
|--------------------------|---------------------|-------------------------------------------------------------|
| Windows 10 22H2          | minimum supported   | Acrylic only (no Mica); Segoe UI (no Variable)              |
| Windows 11 21H2          | full                | Mica via `DWMWA_MICA_EFFECT` (pre-22523 build legacy flag)  |
| Windows 11 22H2+         | full                | Mica/Acrylic/Tabbed via `DWMWA_SYSTEMBACKDROP_TYPE`         |

The crate's `[target.'cfg(target_os = "windows")'.dependencies]` block pins:

```toml
windows = { version = "0.58", features = [
  "Win32_Foundation",
  "Win32_Graphics_Dwm",
  "Win32_Graphics_Gdi",
  "Win32_UI_Controls",
  "Win32_UI_HiDpi",
  "Win32_UI_WindowsAndMessaging",
  "UI_ViewManagement",   # Windows.UI.ViewManagement.UISettings (WinRT)
] }
window-vibrancy = "0.6"
```

## Backdrop: Mica / Acrylic / Tabbed

`window-vibrancy 0.6` is the canonical wrapper. Underlying call:

```rust
DwmSetWindowAttribute(
    hwnd,
    DWMWA_SYSTEMBACKDROP_TYPE,  // 38, available 22H2+
    &(DWMSBT_MAINWINDOW as u32) as *const _ as *const _,
    size_of::<u32>() as u32,
);
```

with values:

| Type             | Constant                        | Win 11 22H2+ | Pre-22523 fallback              | Performance         |
|------------------|---------------------------------|---------------|---------------------------------|---------------------|
| Mica             | `DWMSBT_MAINWINDOW = 2`         | ✅            | `DWMWA_MICA_EFFECT` (legacy 1029) | essentially free    |
| Acrylic          | `DWMSBT_TRANSIENTWINDOW = 3`    | ✅            | (none on Win 10)                | real-time blur — heavy |
| Tabbed (Mica Alt)| `DWMSBT_TABBEDWINDOW = 4`       | ✅            | (none)                           | essentially free    |

Two Win 11 traps:

1. **Set `DWMWA_USE_IMMERSIVE_DARK_MODE` *before* the backdrop** to avoid a visible white flash on dark windows during application.
2. **Never animate window size with Acrylic active** — the real-time blur is heavy enough to drop frames during resize. Document this in `chrome.applyBackdrop({ type: 'acrylic' })`.

The Rust side detects build number via `RtlGetVersion` and selects the legacy `DWMWA_MICA_EFFECT` path on builds <22523.

## Title bar — native chrome

Default. Tauri leaves `decorations: true`, the OS draws everything. `chrome_apply_titlebar` on Windows in native mode is a no-op other than emitting `native-ui://chrome-changed` so JS can resize content for the system-drawn caption height.

## Title bar — custom chrome (the boss fight)

This is the largest engineering risk in MVP and the single biggest reason `tauri-plugin-decorum` and others stay incomplete.

### Why it's hard

Win 11's Snap flyout appears when the cursor *hovers* the maximize button. The OS detects this by sending `WM_NCHITTEST` and seeing if your wndproc returns `HTMAXBUTTON` (9). Tauri's `tao` layer doesn't return `HTMAXBUTTON` — it does basic resize hit-testing only (commit `f35dd03`). Tauri Issue #4531 is open with no ETA. `tauri-plugin-decorum` sidesteps with a Win+Z keystroke synthesizer when the user clicks our custom max button — that's a workaround, not a real solution.

The proper fix is a native HWND subclass.

### The subclass design

```rust
// Sketch — full impl in src/platform/windows.rs (task 14).
use windows::Win32::UI::WindowsAndMessaging::{SetWindowSubclass, DefSubclassProc};
use windows::Win32::UI::Controls::DefSubclassProc;

unsafe extern "system" fn subclass_proc(
    hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM,
    _id_subclass: usize, _ref_data: usize,
) -> LRESULT {
    match msg {
        WM_NCCALCSIZE   => handle_nccalcsize(hwnd, wparam, lparam),
        WM_NCHITTEST    => handle_nchittest(hwnd, lparam),
        WM_NCLBUTTONDOWN => handle_nclbuttondown(hwnd, wparam, lparam),
        WM_NCMOUSEMOVE  => handle_ncmousemove(hwnd, wparam, lparam),
        WM_NCMOUSELEAVE => handle_ncmouseleave(hwnd),
        WM_DPICHANGED   => handle_dpichanged(hwnd, wparam, lparam),
        _ => DefSubclassProc(hwnd, msg, wparam, lparam),
    }
}
```

The end-to-end pattern:

1. Window keeps `WS_OVERLAPPEDWINDOW` styles so the OS gives us snap zones, drop shadows, rounded corners, and snap animations.
2. `DwmExtendFrameIntoClientArea(hwnd, &MARGINS{-1,-1,-1,-1})` extends the DWM frame into client area (gives us titlebar drawing space).
3. `WM_NCCALCSIZE` shrinks the non-client area so client area covers the whole window.
4. JS reports current button rectangles in physical pixels via `chrome.setCaptionButtonRects({ min, max, close })` on every layout, resize, and DPI change.
5. `WM_NCHITTEST` returns:
   - `HTCAPTION` for the drag region
   - `HTMAXBUTTON` for the maximize button rect → triggers Snap flyout
   - `HTMINBUTTON` / `HTCLOSE` for the others
6. `WM_NCLBUTTONDOWN` lets the OS handle the click for `HTMAXBUTTON` (so right-click on the max button gets the Snap menu, double-click maximizes, etc.). Custom click handling is delegated only for the close button if needed.
7. `WM_NCMOUSEMOVE` / `WM_NCMOUSELEAVE` emit `native-ui://caption-hover` with the current state so HTML can show pressed/hover styles.

Budget: **one full month** for end-to-end correctness with all the Win 11 trap mitigations below. See [14-windows-snap-layouts task](../tasks/14-windows-snap-layouts.md).

### Eight specific Windows traps

1. **Maximized state border insets.** When the window maximizes, Windows positions it `frame_x + padding` pixels off-screen on each side. Without `WM_NCCALCSIZE` compensation, your title bar clips off-screen. Compensate using `GetSystemMetricsForDpi(SM_CXFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi)` and similar for Y.

   ```rust
   if IsZoomed(hwnd).as_bool() {
       let dpi = GetDpiForWindow(hwnd);
       let pad_x = GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
       let frame_x = GetSystemMetricsForDpi(SM_CXFRAME, dpi);
       let frame_y = GetSystemMetricsForDpi(SM_CYFRAME, dpi);
       rect.top    += frame_y + pad_x;
       rect.left   += frame_x + pad_x;
       rect.right  -= frame_x + pad_x;
       rect.bottom -= frame_y + pad_x;
   }
   ```

2. **Auto-hide taskbar broken when maximized.** Subtract 1 from `rect.bottom` when zoomed *or* `ABM_GETSTATE`-check for `ABS_AUTOHIDE` and subtract more.

3. **Per-monitor DPI.** Use `GetSystemMetricsForDpi`, never `GetSystemMetrics`. Listen for `WM_DPICHANGED` and recompute frame metrics + caption-button rects.

4. **WebView2 transparency.** Requires the host window also be `transparent: true`. The plugin asserts this and errors with `PluginError::InvalidArgument` if `chrome.applyBackdrop` is called on an opaque window.

5. **`data-tauri-drag-region` doesn't propagate to children** (Tauri Issue #9901). Workaround: an absolutely-positioned drag-only `<div>` over the title-bar background, with caption buttons positioned above with `z-index` + `pointer-events: auto`. See [13-custom-chrome-components task](../tasks/13-custom-chrome-components.md).

6. **Touchscreen drag broken** (#4746). No mitigation in MVP; documented limitation.

7. **Drag-when-unfocused broken** (#4316, #11605, also on macOS). No mitigation in MVP; documented.

8. **Border color in dark mode** picks up accent or light-gray default. Apply `DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &DWMWA_COLOR_NONE, 4)` on Win 11 to remove it.

## Segoe UI Variable / Segoe Fluent Icons

Cannot be bundled (`microsoft/microsoft-ui-xaml#7055`). Segoe UI Variable ships only on Win 11; Win 10 has Segoe UI.

The CSS family-name in WebView2 must use one of the three subfamily names — the plain `"Segoe UI Variable"` doesn't resolve:

```css
font-family:
  "Segoe UI Variable Text", "Segoe UI",   /* Win 11 then Win 10 system */
  "Inter Variable",                        /* bundled cross-platform fallback */
  -apple-system, BlinkMacSystemFont, system-ui,
  "Cantarell", Roboto, "Helvetica Neue", sans-serif;
```

`@native-ui/tokens` ships **Inter Variable** (OFL 1.1) as the bundled cross-platform fallback at `--nui-font-sans`. Per-component sizing (Display/Text/Small) is implemented via Tailwind size scales, not separate font families.

For icons: bundle **Fluent UI System Icons** (MIT, microsoft/fluentui-system-icons; SVG and TTF). Runtime-detect Segoe Fluent Icons via `document.fonts.check('1em "Segoe Fluent Icons"')` and prefer it when present. See [09-icons.md](./09-icons.md).

## Accent color

The CSS `AccentColor` / `AccentColorText` system color keywords work in WebView2 for many cases, so the **first attempt is pure CSS**. For full control (read RGBA, push as `--nui-accent`):

```rust
// WinRT — UI.ViewManagement.UISettings
let settings = UISettings::new()?;
let accent: Color = settings.GetColorValue(UIColorType::Accent)?;
// (R, G, B, A) — alpha is typically 255
```

This is correct even with "Automatic accent" enabled. (`DwmGetColorizationColor` is wrong in that case — do not use it.)

Subscribe via `UISettings::ColorValuesChanged` and re-emit `native-ui://accent-changed`.

## Theme detection

Read `UISettings::GetColorValue(UIColorType::Background)` and threshold luminance to determine light vs dark; cross-check via `Personalize` registry key `AppsUseLightTheme` (`HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize\AppsUseLightTheme`) for app-vs-system distinction.

Subscribe via the same `UISettings::ColorValuesChanged` event.

## Reduced motion / contrast

- **Reduced motion**: `SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION)` returns `BOOL` for "Show animations in Windows" preference. Subscribe via `WM_SETTINGCHANGE`.
- **Contrast**: `SystemParametersInfoW(SPI_GETHIGHCONTRAST)` returns `HIGHCONTRASTW` struct; check `dwFlags & HCF_HIGHCONTRASTON`. Subscribe via `WM_SETTINGCHANGE`.

CSS exposes `prefers-reduced-motion` and `forced-colors: active` natively, but Rust-side detection is needed because the plugin's `chrome.applyBackdrop` should refuse Acrylic in `forced-colors: active` mode (renders incorrectly).

## Fluent 2 motion tokens

`@fluentui/tokens` (MIT) on npm provides:

- Durations: `50/100/150/200/250/300/400/500ms`
- Curves: `decelerateMid: cubic-bezier(0.1, 0.9, 0.2, 1)` (entrances), `accelerateMid: cubic-bezier(0.7, 0, 1, 0.5)` (exits), `easyEase: cubic-bezier(0.33, 0, 0.67, 1)` (standard)

Mirror these in `@native-ui/tokens` rather than depending on `@fluentui/tokens` directly — keeps the dependency footprint smaller. See [08-theming.md § motion](./08-theming.md#motion).

The "Reveal" hover spotlight reproduces in pure CSS via a radial-gradient `::before` overlay tracking `mousemove`-set CSS custom properties:

```css
.nui-reveal::before {
  content: "";
  position: absolute; inset: 0;
  background: radial-gradient(circle at var(--nui-reveal-x) var(--nui-reveal-y),
    rgba(255,255,255,0.06) 0%, transparent 60%);
  pointer-events: none;
}
```

Connected animations map cleanly to the View Transitions API (Baseline in WebView2 since Chromium 111+).

## Accessibility

Narrator + WebView2 accessibility actually works well — better than WinUI 3 hosted WebView2 (a known WinUI bug, microsoft-ui-xaml#8058). All standard ARIA maps correctly through Chromium's UIA provider.

The plugin's custom title bar must:

- Wrap in `<header role="banner">`
- Use real `<button aria-label="Minimize">` etc. for caption buttons (NOT divs with `role="button"`)
- Support `forced-colors: active` (high contrast mode) — see [08-theming.md § high contrast](./08-theming.md#high-contrast)
- Avoid `box-shadow` for elevation in `forced-colors: active` mode (it renders as solid black)

## Error handling specifics

- If subclassing fails (rare; HWND already consumed), return `PluginError::Platform("subclass attach failed")`.
- If `DwmSetWindowAttribute` returns `E_INVALIDARG` on a feature unsupported by the build (e.g., `DWMWA_BORDER_COLOR` on Win 10), log via `tracing::debug!` and continue — the rest of the chrome path still works.
- If `chrome.setCaptionButtonRects` is called on a window whose subclass is not yet installed (race during boot), buffer the rects and apply them after the subclass attaches.

## Open questions

- Whether to upstream the subclass to `tao` once the implementation is stable, vs keep plugin-side. Probably plugin-side until the API surface settles.
- Whether to support the legacy non-DWM path (Windows 7) — **no**, dropped from MVP and v1; document baseline as Win 10 22H2.
- Whether `chrome.applyBackdrop({ type: 'acrylic' })` should auto-downgrade to `'mica'` during a resize gesture — research suggests yes; flag for v1.
