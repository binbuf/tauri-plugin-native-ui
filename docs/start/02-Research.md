# `tauri-plugin-native-ui`: Build it, but smaller, slower, and Adwaita-first

**Verdict: build it, but cut roughly half the scope as proposed.** The plugin fills a real gap — no maintained library combines Tauri 2 plugin distribution, dual React 18.3 + Svelte 5 frontends, Tailwind 4 native chrome (titlebar/menu/tray), and OS-flavored components. But the proposed surface — full HTML emulation of native widgets across three OSes for ~25 components plus five demo apps, dual-framework, with visual regression — is the exact scope-and-solo-maintainer profile that killed Photon, react-photonkit, react-desktop, custom-electron-titlebar, and angular-desktop-ui. The 15-year industry verdict on HTML-mimics-native is unanimous: **chase the uncanny valley and you lose; chase a flavored-but-honest design system and you win.** Reframe this as "OS-flavored shadcn for Tauri 2" — a hybrid where window chrome is genuinely native (real NSMenu, real DWM frame, real GTK header bar) and *everything inside the window* is an open-source design system with three platform skins. That's the only version of this project that survives 24 months.

The rest of this report walks the evidence: the competitive graveyard, what Tauri 2 actually exposes today, three platform deep dives, a recommended package and plugin architecture, every component with platform notes, a testing/distribution plan, and a named-risk register with mitigations.

## Competitive landscape: a fragmented graveyard with one narrow opening

There is **no direct competitor** shipping the proposed bundle, but the ecosystem is fragmented into single-purpose plugins and a long line of abandoned projects. The closest overlap is **`agmmnn/tauri-controls`** (npm `tauri-controls` + `@tauri-controls/{svelte,solid,vue}`) — multi-framework HTML-simulated window controls — which is **stagnant since August 2023**. The next closest is **`clearlysid/tauri-plugin-decorum`** (~300 ⭐), which the author explicitly placed in *maintenance mode* in Sept 2025 with a README note: "I hope the core team incorporates all these within Tauri and I look forward to making this plugin obsolete." Beyond those, **Xel** (jarek-foksa, ~25 vanilla-JS Web Components, MIT, actively maintained) is the only "native-feel" component library still being updated — but it has no React/Svelte bindings and is Electron-era.

The historical record is brutal. **`gabrielbull/react-desktop`** (~9.5k ⭐, the most-starred attempt) has been effectively abandoned for four years. **Photon** (Electron's original macOS-feel kit) and **`react-photonkit`** died in 2018–2021. **`mclellac/adwaita-web`** is the only currently-active Adwaita-in-HTML port, but it's vanilla JS and lacks framework adapters. **Microsoft Fluent UI React v9** is excellent but ships *Fluent Design* (modern Microsoft web aesthetic), not Win32 chrome — it won't satisfy a "looks like a native Windows desktop app" goal. **Adobe react-aria / react-spectrum** ships gold-standard accessibility primitives but is unstyled and React-only.

Against this, the **shadcn/ui + Radix + Bits UI + tauri-ui starter** stack has become the de facto winner of Tauri UI mindshare (`bunx create-tauri-ui@latest`), but is *deliberately not OS-mimetic*. Tauri's official guidance in Discussion #8387 explicitly tells developers: "On Windows, you can't really have a transparent native titlebar; instead, most apps will hide the native titlebar and **create a custom one using HTML/CSS/JS**." That sentence is your market opening — **the Tauri team punts custom chrome to userspace and hasn't filled the gap themselves**. Issues #2663 (open since 2021), #4973, and #9458 are all unresolved feature requests for native-controls support. There is genuine demand. There just isn't a path that hasn't gotten somebody to abandonment.

The pattern of failure across all prior attempts is consistent: **(1) exciting v0.x release, (2) ~18 months of slowing commits, (3) maintainer burnout when an OS major version (macOS 26 Liquid Glass, Win 11, GTK4) breaks half the components, (4) archive**. The Higgins/Atwood "uncanny valley of UI" critique remains the dominant industry verdict — Java Swing, Electron-era Photon, and angular-desktop-ui all stand as cautionary tales. **Slack, VSCode, Discord, and Atom never even tried** to mimic native; all explicitly chose custom design languages and shipped at scale.

## Honest critique: cut scope, shed one framework, ship Adwaita not Linux

**The dual React + Svelte target is the single largest unforced error in the proposed plan.** It doubles testing matrices (3 OSes × 2 frameworks × 25 components × 2 themes = 300 baseline visual-regression captures *minimum*), forces you to either pick a state-machine middleware like Zag.js / Ark UI for the core (which makes the API less idiomatic in *both* frameworks) or maintain two genuinely separate component implementations. Bits UI is Svelte-only. Radix is React-only. react-aria is React-only. There is no library that gives you a polished base in *both* frameworks; you are signing up to translate every behavior. Look at how Ark UI itself runs: their Svelte adapter routinely lags the React one by weeks-to-months, and Ark has a paid team. **Recommendation: ship React 18.3 / 19 first; treat Svelte 5 as a v2.x or community-maintained adapter.** This is the single biggest scope cut on offer — accept it.

**Targeting all three OSes "from day one" is the second unforced error.** Linux is qualitatively harder than macOS or Windows: WebKitGTK 2.x lags Safari/Chromium by 12–24 months on CSS features, has documented `backdrop-filter` rendering bugs (WebKit #169988, #217476, #269953) that *kill* the Mica/vibrancy aesthetic on the very platform that needs the most help, has no DE-uniform "native feel" (GNOME CSD ≠ KDE SSD ≠ XFCE), and Tauri maintainers themselves said in Discussion #8524: *"webkitgtk getting worse/more unstable each release… i can't 100% recommend tauri (for Linux) as of now."* **Recommendation: ship macOS + Windows as v1; ship Linux Adwaita-only as v1.1; explicitly disclaim KDE/Breeze, XFCE, and other DEs as "best-effort, defaults to Adwaita-light".** Linux fragmentation is not a problem you can solve — it's a problem you must scope around.

**The "uncanny valley" trap applies most acutely to four components**: title bar (people *will* notice when traffic lights jump on theme change), context menus (VoiceOver and Narrator integration breaks when these are HTML), the macOS global menu bar (this *is* the system menu bar — it cannot be replaced by HTML), and rubber-band scroll (cannot be replicated faithfully in WKWebView CSS). Three of those four must use real native APIs. Only the last requires accepting "native or off, no middle ground."

**The macOS global menu bar specifically is not negotiable.** It is owned by `NSApplication`, rendered by the system at the top of the screen, and there is no public *or private* API to replace it with HTML. The plugin must use Tauri 2's built-in `tauri::menu` API (which wraps `muda` underneath and is fully driveable from JS via `@tauri-apps/api/menu`). The component-library equivalent on macOS is therefore *a JS-side declarative menu reconciler that diffs against the real native menu*, not an HTML menu bar. Don't fight this.

**The maintenance-burden math is sobering.** A realistic matrix is: 3 OSes × 2 frameworks × ~25 components × 2 themes × accessibility audit per quarter × visual-regression baselines per OS major release = 600+ snapshots refreshed per macOS/Win/GNOME annual cycle. macOS 26 Tahoe introduced "Liquid Glass" (already required a new `tauri-plugin-liquid-glass`), Windows 11 introduced Mica/Acrylic/Tabbed (a full DWM rework), GNOME 47 changed the accent color story (added `org.freedesktop.appearance`/`accent-color` to the portal). **Each platform major breaks ≥10% of your components.** The historical pattern: solo maintainer survives one major cycle, burns out on the second.

**Other hard pushbacks:**

- **System tray, notifications, dialogs are already first-party Tauri plugins.** Don't reinvent them; depend on `tauri-plugin-dialog`, `tauri-plugin-notification`, `tauri::tray`. Your plugin's job is *coordination*, not *core functionality*.
- **You cannot ship SF Pro, SF Symbols, or Segoe Fluent Icons.** Apple's SF Font License: *"You may not embed the Apple Font in any software programs or other products."* SF Symbols: *"You may not use SF Symbols — or glyphs that are substantially or confusingly similar — in your app icons, logos."* Microsoft Segoe EULA: *"This license does not grant you the right to distribute or sublicense all or part of the Software to any third party."* Plan for runtime detection only, with Lucide / Phosphor / Fluent UI System Icons (MIT) as bundled fallbacks.
- **`macOSPrivateApi: true` is App-Store-incompatible.** Apps that use private API will pass notarization but get rejected from the Mac App Store. Make it opt-in per feature; ship a "safe mode" code path that uses CSS `backdrop-filter` instead of `NSVisualEffectView`.
- **Snap Layouts on Windows is the single largest engineering risk** — not a small bug. The Win 11 Snap flyout requires the OS to receive `HTMAXBUTTON` from `WM_NCHITTEST`, but WebView2 owns its child HWND and consumes mouse events. No mainstream Tauri plugin currently does this end-to-end correctly. `tauri-plugin-decorum` sidesteps with a Win+Z keystroke synthesizer, which is a workaround, not a real solution. Solving it properly requires native window subclassing + a JS↔Rust button-rect-sync IPC channel. Budget a full month for this alone.

If after all that you still want to build the project, **the right framing is "OS-flavored shadcn for Tauri 2"**. That positioning concedes the uncanny-valley critique, leans into the shadcn/Tailwind ecosystem you already plan to use, and reframes your unique value as: *the only Tauri 2 plugin that bundles platform-detected design tokens, real native chrome (titlebar, menu, tray, dialogs, vibrancy), and an opinionated headless-component layer with built-in three-OS theming*.

## Platform deep dive: macOS — solved problems, hard problems, and a private-API trap

**Custom title bar is essentially solved as of Tauri 2.4+.** The built-in `titleBarStyle: "Overlay"` + `hiddenTitle: true` + `trafficLightPosition: { x: 19, y: 24 }` config is the canonical path. The Rust equivalent on `WebviewWindowBuilder` works the same. The catch is that **the built-in API only sets the *initial* position** — traffic lights re-snap to (0,0) on theme change, fullscreen exit, and certain resize transitions. For dynamic re-positioning you need objc2 calls into `[NSWindow standardWindowButton:]` and re-application on `windowDidExitFullScreen`, `windowDidBecomeMain`, and `effectiveAppearanceDidChange`. Tauri Issue #14072 (built-in API broken when `unstable` feature is enabled) is still open mid-2025; #13790 (no JS-side `trafficLightPosition`) is similarly open. **`tauri-plugin-decorum`** (clearlysid) and **`tauri-plugin-trafficlights-positioner`** are the community workarounds; both should be referenced as prior art and probably partially absorbed.

**The `objc2` / `objc2-foundation` / `objc2-app-kit` / `block2` ecosystem is the right choice for new plugins** as of late 2025. The old `objc` and `cocoa` crates are deprecated upstream (servo/core-foundation-rs#731 explicitly recommends `objc2-app-kit`). Tauri's own ecosystem has migrated: `wry` (#1239), `tray-icon` (#172), `window-vibrancy` (#150), `global-hotkey` (#99), `muda` — all on objc2. Versions to pin: `objc2 = "0.6"`, `objc2-foundation = "0.3"`, `objc2-app-kit = "0.3.2"`, `block2 = "0.6"`. The `MainThreadMarker` API is the safety contract; combine with `tauri::AppHandle::run_on_main_thread()` for any AppKit access. Use `objc2::define_class!` to subclass `NSWindow` or implement `NSWindowDelegate` — this is how you observe fullscreen-enter/exit events to re-position traffic lights.

**`window-vibrancy 0.6.x`** is mature, supports all 19 `NSVisualEffectMaterial` variants, and exposes the macOS 26 (Tahoe) `NSGlassEffectView` for Liquid Glass. It requires `macOSPrivateApi: true` *and* the matching `macos-private-api` Cargo feature on `tauri` (Issue #11142 — they MUST match), plus `transparent: true` window and CSS `background: transparent` on `html, body`. **App Store implication:** any app using `macOSPrivateApi: true` will pass notarization but be rejected from the Mac App Store. Ship a safe-mode code path that uses CSS `backdrop-filter: blur(50px) saturate(180%)` instead — it produces a passable approximation that's App-Store-eligible.

**The macOS global menu bar is fully driveable from JS via `@tauri-apps/api/menu` — but cannot be replaced by HTML.** Capabilities: `Menu`, `Submenu`, `MenuItem`, `CheckMenuItem`, `IconMenuItem`, `PredefinedMenuItem`, with full mutation (`setText`, `setEnabled`, `setChecked`, `setAccelerator`, `setIcon`, `append`, `insert`, `remove`). `await menu.setAsAppMenu()` registers it; `setAsWindowMenu` is a no-op on macOS (the menu is app-wide). Permissions required are extensive — ~24 separate `menu:allow-*` entries. **Caveat:** every property setter is an asynchronous IPC roundtrip; rebuilding a 50-item menu structure has perceptible latency. **Architecture implication:** the plugin should ship a *declarative menu API* on top — JSON/TS schema → reconciler that diffs against the live `Menu` tree and calls minimal `set_text` / `insert` / `remove`. That's a real value-add over the verbose imperative API.

**SF Pro and SF Symbols cannot be redistributed cross-platform.** On macOS you can render them via `font-family: -apple-system, "SF Pro Text", system-ui` (the system has the font; you reference it, you don't ship it) and the Tauri `IconMenuItem::NativeIcon` enum exposes legitimate runtime NSImage names (`AddTemplate`, `BookmarksTemplate`, `CautionTemplate`, etc.). For everything else, fall back to **Phosphor Icons** (MIT, six weights — closest visual analog to SF Symbols) bundled per-icon-component.

**Three macOS hard problems to call out explicitly:**

1. **Rubber-band scroll cannot be replicated** in WKWebView via CSS. `overscroll-behavior: none` partially suppresses it on the root document since Safari 16; for inner containers it works as spec'd. To *disable* native bounce you'd walk into the WKWebView's NSScrollView via objc2 and set `verticalScrollElasticity = .none` (Tauri/wry doesn't expose this — wry#557 still open). **Recommendation: don't try to simulate; either accept native, or expose a Rust API to disable.**
2. **System accent color is not exposed by WKWebView.** No equivalent of Firefox's `AccentColor` system color. Tauri Issue #8590 confirms. The plugin must read `NSColor.controlAccentColor` natively, listen for `NSSystemColorsDidChangeNotification`, and push to JS as a CSS custom property.
3. **VoiceOver expects real NSMenu items.** Custom HTML menus break the macOS menu rotor (`VO+M`) and don't integrate with the menu-rotor or ⌃F2 menu-bar focus shortcut. Use real native menus for anything menu-shaped — context menus included via `menu.popup()`. Custom HTML menus should be reserved for app-specific overlays (command palettes, popovers) that aren't menus semantically.

## Platform deep dive: Windows — Mica is easy, Snap Layouts is the boss fight

**Mica / Acrylic / Tabbed via `window-vibrancy 0.6`** is solved. The crate uses `DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ...)` with `DWMSBT_MAINWINDOW` (Mica), `DWMSBT_TRANSIENTWINDOW` (Acrylic on Win 11), or `DWMSBT_TABBEDWINDOW`, falling back to the older `DWMWA_MICA_EFFECT` on builds prior to 22523. Performance: Mica is essentially free (sampled once at window-move); Acrylic is real-time blur and noticeably heavier — **never animate window size with Acrylic active**. Set `DWMWA_USE_IMMERSIVE_DARK_MODE` *before* applying the backdrop to avoid a visible flash on dark windows.

**The hard Windows problem is Snap Layouts.** Win 11's Snap flyout appears when the cursor *hovers* the maximize button, which the OS detects by sending `WM_NCHITTEST` and seeing if your wndproc returns `HTMAXBUTTON` (9). Tauri's tao layer doesn't return `HTMAXBUTTON` — it does basic resize hit-testing only (commit `f35dd03`). Tauri Issue #4531 ("Snap layouts support on Windows when using frameless windows") is open with no ETA. `tauri-plugin-decorum` does *not* implement true `HTMAXBUTTON`; it sidesteps with a Win+Z keystroke. **The proper fix requires:** subclassing the HWND in the plugin's `init` hook, keeping `WS_OVERLAPPEDWINDOW` styles (so OS gives you snap, shadows, rounded corners, animations), calling `DwmExtendFrameIntoClientArea(hwnd, &MARGINS{-1,-1,-1,-1})`, handling `WM_NCCALCSIZE` to shrink the non-client area, handling `WM_NCHITTEST` to return `HTCAPTION`/`HTMAXBUTTON`/`HTMINBUTTON`/`HTCLOSE` based on rectangles synced from JS, and handling `WM_NCLBUTTONDOWN` + `WM_NCMOUSEMOVE` + `WM_NCMOUSELEAVE` for click and hover. JS reports the current button rectangles in physical pixels via a `setCaptionButtonRects({min, max, close})` IPC call on every layout/resize/DPI change; Rust emits `native-ui://caption-hover` events back so HTML can show pressed/hover styles. **Budget a full month for this; it's the single largest engineering risk.**

**Eight specific Windows traps to handle:**

1. **Maximized state border insets:** When the window maximizes, Windows positions it `frame_x + padding` pixels off-screen on each side. Without `WM_NCCALCSIZE` compensation (`if IsZoomed(hwnd) { rect.top += frame_y + pad; }` plus the four side compensations using `GetSystemMetricsForDpi(SM_CXFRAME/SM_CYFRAME/SM_CXPADDEDBORDER, dpi)`), your title bar clips off-screen.
2. **Auto-hide taskbar broken when maximized:** Subtract 1 from `rect.bottom` when zoomed, or `ABM_GETSTATE`-check for `ABS_AUTOHIDE` and subtract more.
3. **Per-monitor DPI:** Use `GetSystemMetricsForDpi`, not `GetSystemMetrics`. Listen for `WM_DPICHANGED` and recompute frame metrics + caption-button rects.
4. **WebView2 transparency** requires the host window also be `transparent: true`.
5. **`data-tauri-drag-region` doesn't propagate to children** (Issue #9901). Workaround: absolutely-positioned drag-only `<div>` over the title-bar background, with caption buttons positioned above with z-index + `pointer-events`.
6. **Touchscreen drag broken** (#4746).
7. **Drag-when-unfocused broken** (#4316, #11605) — same on macOS.
8. **Border color in dark mode** picks up accent or light-gray default; use `DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, &DWMWA_COLOR_NONE, 4)` on Win 11 to remove it.

**Segoe UI Variable / Segoe Fluent Icons cannot be bundled** (`microsoft/microsoft-ui-xaml#7055` confirms Microsoft has refused to relicense). **Segoe UI Variable ships only on Win 11**; Win 10 has Segoe UI. The CSS family-name in WebView2 must be one of `"Segoe UI Variable Display"` / `"Segoe UI Variable Text"` / `"Segoe UI Variable Small"` — the plain `"Segoe UI Variable"` doesn't resolve. **Recommended stack:**

```css
font-family:
  "Segoe UI Variable Text", "Segoe UI",
  "Inter Variable",
  -apple-system, BlinkMacSystemFont, system-ui,
  "Cantarell", Roboto, "Helvetica Neue", sans-serif;
```

Bundle **Inter Variable** (OFL 1.1) as the cross-platform fallback. For icons, bundle **Fluent UI System Icons** (MIT, microsoft/fluentui-system-icons) which ships both SVGs and TTF font files; runtime-detect Segoe Fluent Icons via `document.fonts.check('1em "Segoe Fluent Icons"')` and prefer it when present.

**Accent color** is read via `windows::UI::ViewManagement::UISettings::GetColorValue(UIColorType::Accent)` (correct even with "Automatic accent" enabled — `DwmGetColorizationColor` is wrong in that case). The CSS `AccentColor` / `AccentColorText` system color keywords work in WebView2 for many cases without a native call — try the pure-CSS path first, expose `getAccentColor()` for full control.

**Fluent 2 motion tokens** are fortunately published openly via `@fluentui/tokens` on npm (MIT). Concrete values: durations `50/100/150/200/250/300/400/500ms`; curves `decelerateMid: cubic-bezier(0.1, 0.9, 0.2, 1)` for entrances, `accelerateMid: cubic-bezier(0.7, 0, 1, 0.5)` for exits, `easyEase: cubic-bezier(0.33, 0, 0.67, 1)` standard. Reveal-effect "spotlight hover" can be reproduced in pure CSS with a radial-gradient `::before` overlay tracking `mousemove`-set CSS custom properties. **Connected animations** map cleanly to the View Transitions API (`document.startViewTransition()`), now Baseline in WebView2 since Chromium 111+.

**Narrator + WebView2 accessibility actually works well** — better than WinUI 3 hosted WebView2 (a known WinUI bug, microsoft-ui-xaml#8058). All standard ARIA maps correctly through Chromium's UIA provider. The plugin's custom title bar must add `<header role="banner">` + `<button aria-label="Minimize|Maximize|Close">`, support `forced-colors: active`, and avoid `box-shadow` for elevation in high-contrast mode.

## Platform deep dive: Linux — pick GNOME, scope around fragmentation

**Linux is the hardest platform by far** and the most likely to consume disproportionate maintenance effort. WebKitGTK 4.1 lags Safari/Chromium by 12–24 months on CSS features and has documented `backdrop-filter` rendering bugs (WebKit #169988, #217476, #269953) that produce artifacts on the very feature you'd use to simulate Mica/vibrancy. The Tauri team's own assessment in Discussion #8524: *"webkitgtk getting worse/more unstable each release."* WebRTC isn't available without custom webview builds (Discussion #8426). Ubuntu 22.04 doesn't ship `webkit2gtk-4.1` natively (Issue #11763). System tray on Wayland is flaky in dev mode and `.deb` builds (Issue #14234) but works in AppImage.

**The DE fragmentation problem is structural, not solvable.** GNOME uses Client-Side Decorations everywhere; KDE Plasma still uses Server-Side Decorations by default; XFCE/Cinnamon/MATE/Pantheon/Hyprland/Sway each have their own conventions. There is no "Linux native look." If you `decorations: false` globally, KDE users get a weird decoration-less window and GNOME users get the expected behavior. **Recommendation: Adwaita-first, with `XDG_CURRENT_DESKTOP`-based detection that conditionally disables decorations only when DE ∈ {GNOME, Pantheon, Cinnamon, Budgie} and leaves SSD intact on KDE/Plasma.** Don't try to redraw a fake KWin-style title bar; KDE users complain about that pattern in every Vivaldi/Discord forum thread.

**Use `ashpd`** (Rust + zbus wrapper for XDG Desktop Portals, ~550K downloads/month) for theme/accent/contrast detection through `org.freedesktop.appearance` (`color-scheme: 0|1|2`, `accent-color: (ddd)` tuple, `contrast: 0|1`). This is the portable, Flatpak-safe path. Falling back to `gsettings` is non-portable. ArchWiki and KDE bug #446674 both confirm: GTK3 + Wayland fractional scaling at 125%/150%/175% produces blurry text — that's a WebKitGTK constraint, not a plugin bug. **Don't use 1px hairline borders; use 1.5–2px or `box-shadow` outlines.**

**Adwaita styling translates well to CSS** because libadwaita 1.4+ already exposes its design as CSS variables: `--accent-bg-color`, `--accent-fg-color`, `--window-bg-color`, `--card-bg-color`, `--headerbar-bg-color`, `--sidebar-bg-color`, `--dim-opacity`, `--disabled-opacity`, `--window-radius`, plus the `--accent-{blue,teal,green,yellow,orange,red,pink,purple,slate}` palette. Mirror these as your design tokens. Reference `mclellac/adwaita-web` as prior art. Key Adwaita components to simulate: `AdwHeaderBar`, `AdwViewSwitcher`, `AdwActionRow` / `AdwExpanderRow` / `AdwSwitchRow`, `AdwPreferencesPage` (boxed-list pattern), `AdwToolbarView`, `AdwNavigationSplitView`, `AdwStatusPage`, `AdwBanner`, `AdwToast`, `AdwDialog`.

**Cantarell (OFL 1.1, GNOME default), Inter (OFL 1.1), and Noto Sans Latin (OFL 1.1)** are all freely bundleable. Recommended Linux stack: `"Cantarell", "Inter", "Noto Sans", system-ui, sans-serif`. Note `system-ui` does *not* pick up the user's GTK font preference — read `gsettings get org.gnome.desktop.interface font-name` and inject as a CSS variable for high fidelity.

**Translucency: skip Linux.** `window-vibrancy` is explicitly Unsupported on Linux: *"Blur and any vibrancy effects are controlled by the compositor installed on the end-user system."* KWin has `_KDE_NET_WM_BLUR_BEHIND_REGION` (X11) and `org_kde_kwin_blur` (Wayland), but Mutter has nothing public. Document translucency as macOS/Windows-only and treat KDE blur as an opt-in advanced feature.

**Accessibility via AT-SPI / Orca works** — WebKitGTK exposes the DOM accessibility tree to AT-SPI, so standard ARIA "just works." Less battle-tested than VoiceOver/Narrator; some ARIA patterns ship lingering bugs. **AccessKit's Linux backend is less mature than Windows/macOS** — don't promise Orca parity.

## Recommended architecture: Adwaita-first monorepo with a thin Rust plugin

The repo structure should follow the patterns of TanStack and Ark UI (multi-framework cores), and the Rust plugin should mirror `tauri-apps/plugins-workspace` (`v2` branch) — particularly `plugins/dialog` and `plugins/window-state` for layout, `plugins/fs` for permissions sophistication.

```
tauri-plugin-native-ui/
├── crates/
│   └── tauri-plugin-native-ui/
│       ├── src/
│       │   ├── lib.rs                # Builder + re-exports
│       │   ├── commands.rs           # #[tauri::command] surface
│       │   ├── desktop.rs            # generic desktop impl
│       │   ├── error.rs
│       │   ├── models.rs             # shared serde types
│       │   └── platform/
│       │       ├── mod.rs            # cfg-gated re-exports
│       │       ├── macos.rs          # objc2 calls, traffic lights, vibrancy delegate
│       │       ├── windows.rs        # DWM, WM_NCHITTEST, UISettings
│       │       └── linux.rs          # ashpd, gtk_window.set_titlebar(None)
│       ├── permissions/
│       │   ├── default.toml          # safe baseline
│       │   ├── chrome.toml           # title bar + vibrancy
│       │   ├── menu.toml             # extends core menu permissions
│       │   └── autogenerated/commands/*.toml
│       ├── examples/kitchen-sink/    # ready-to-run Tauri app
│       ├── build.rs                  # tauri-plugin build helper
│       └── Cargo.toml                # links = "tauri-plugin-native-ui"
├── packages/
│   ├── core/                         # @native-ui/core   — TS, framework-agnostic
│   ├── tokens/                       # @native-ui/tokens — CSS vars + JS objects
│   ├── tauri-bindings/               # @native-ui/tauri  — invoke() wrappers
│   ├── react/                        # @native-ui/react  — adapters (v1 priority)
│   ├── svelte/                       # @native-ui/svelte — adapters (v2.x or community)
│   └── icons/                        # @native-ui/icons  — runtime-resolution icon registry
├── examples/
│   ├── react-kitchen-sink/
│   ├── mini-music-react/
│   ├── mini-contacts-react/
│   └── mini-notepad-react/
├── docs/                             # Starlight on Astro
├── pnpm-workspace.yaml
├── .changeset/config.json            # linked: [["@native-ui/*"]]
└── package.json
```

**Scaffold with** `npx @tauri-apps/cli plugin new native-ui --no-api` (the CLI is the canonical scaffolder; there is no separate `cargo create-tauri-plugin`). Manually add the JS workspace packages — the auto-generated `guest-js/` is too monolithic for dual frameworks. Pin `links = "tauri-plugin-native-ui"` in `Cargo.toml` (mandatory for the permissions system to find the manifest at consumer build time).

**The plugin's Rust API surface** should be intentionally small — *coordination*, not core functionality. Concrete commands:

- `chrome.applyTitleBar({ style, trafficLightInset?, captionRects?, useDecorations? })` — the platform module dispatches.
- `chrome.applyBackdrop({ type: 'mica' | 'acrylic' | 'tabbed' | 'vibrancy' | 'none', material?: NSVisualEffectMaterial, dark?: bool })` — wraps `window-vibrancy`.
- `chrome.setCaptionButtonRects({ min, max, close })` — for Win 11 Snap Layouts hit-testing.
- `theme.subscribe()` — emits `native-ui://theme-changed` (light/dark), `native-ui://accent-changed` (rgba), `native-ui://reduced-motion-changed`, `native-ui://contrast-changed`.
- `menu.applyDeclarative({ schema })` — the JSON-schema reconciler over `tauri::menu::Menu`.
- `tray.applyDeclarative({ schema })` — same pattern over `tauri::tray::TrayIconBuilder`.
- `platform.info()` — returns `{ os, version, de?, isAppStoreBuild, supportsMica, supportsLiquidGlass }`.

**Permissions design** should mirror the `tauri-plugin-fs` granularity. Provide hand-written sets like `allow-chrome`, `allow-menu-readonly`, `allow-menu-mutate`, `allow-tray-readonly`, `allow-tray-mutate`, plus a `default` set that grants only safe read-only operations. Document App Store implications inline — apps using `allow-chrome-vibrancy` should get a build-time warning if `macOSPrivateApi` is enabled.

**Theming via Tailwind 4 `@theme` + `:root[data-platform="…"]` overrides** is the cleanest pattern. Set the platform attribute at boot from `@tauri-apps/plugin-os` `type()`. Author tokens in W3C DTCG JSON, build with Style Dictionary 4 to emit CSS for Tailwind's `@theme` plus per-platform `:root` blocks. **Avoid runtime token computation** (5–15ms cold-start cost in WKWebView). For `prefers-reduced-motion`, set durations to `1ms` rather than removing the `transition` property — keeps event timing intact.

**Icon strategy** is layered:

1. Bundle **Lucide** (ISC, ~1500 icons), **Fluent UI System Icons** (MIT, 5,700+), and **Phosphor** (MIT, 1,500+, six weights). Adwaita SVG subset (LGPL-3 OR CC-BY-SA-3) optional.
2. Per-icon resolution via `<Icon name="search" platform="auto|mac|win|linux|generic" />`.
3. Runtime detection — `document.fonts.check('1em "Segoe Fluent Icons"')` for Win 11; on macOS try `font-family: -apple-system, "SF Pro Text"` with PUA codepoints, fall back to Phosphor SVG if FontFaceSet reports a fallback render.
4. Per-icon SVG components for the public API; SVG sprite for the chrome's always-on icons (60–80 of them) to amortize the load.

**Animation**: Tokens-first, library-agnostic. Ship `@native-ui/tokens` with both Material 3-aligned and Fluent 2-aligned curves and durations. Default to **CSS keyframes + cubic-bezier** for ≤400ms UI animations. Reserve **Motion One's `spring()` generator** (~4KB framework-agnostic) for drag-to-dismiss sheets, swipe gestures, popover-during-scroll positioning, sidebar resize. **Single-document View Transitions API is now safely usable on all three Tauri webviews as of April 2026** (WebView2 ✅, WKWebView ✅ Safari 18+, WebKitGTK 2.44+ ✅) — feature-detect with `if (!document.startViewTransition) fallback...`. Cross-document transitions are still landing on WebKitGTK; don't rely on them.

**Virtualization via `@tanstack/react-virtual` and `@tanstack/svelte-virtual`** (both wrap `@tanstack/virtual-core`, ~10–15KB). Tree views: flatten the tree to a visible-rows array each render; `count = rows.length`; `estimateSize = (i) => rows[i].height ?? 28`. Animate the *range* (a wrapper div), not individual rows, when expanding/collapsing — avoids stutter (Issues #659, #381). Provide tight `estimateSize` and `overscan: 3–5` for variable-height scrolling.

**Accessibility primitives**: pick **Zag.js state machines in `@native-ui/core`** + thin React/Svelte adapters. This is the only architecture that gives uniform behavior across both frameworks without doubling code. Ark UI itself works this way; their state machines are battle-tested. Where Zag.js doesn't cover a behavior, fall back to **react-aria** in the React adapter and **Bits UI / Melt** in the Svelte adapter — accept that the two frameworks will have slightly different a11y backings under identical APIs. **Don't use Radix in the React adapter** — it duplicates everything react-aria does with worse i18n and screen-reader testing.

## Component catalog with platform notes

The proposed scope is ~25 components. The following table captures the platform-specific design decisions for each. **"Native"** means use real OS API; **"HTML"** means render in webview with platform-specific tokens; **"Hybrid"** means HTML for visuals, native API for the integration point.

**Title bar**: Hybrid. macOS — Tauri 2.4+ overlay style with traffic-light inset; objc2 re-position on theme/fullscreen/resize via `define_class!` `NSWindowDelegate`. Windows — native HWND subclass with `WM_NCCALCSIZE` + `WM_NCHITTEST` returning `HTMAXBUTTON` for Snap Layouts; HTML caption buttons sync rectangles to Rust. Linux — `gtk_window.set_titlebar(None)` only on GNOME/CSD-friendly DEs; leave SSD intact on KDE.

**Menu bar**: Native on macOS (real `tauri::menu`-driven `NSMenu` rendered by the OS at the top of the screen — no HTML alternative exists). Hybrid on Windows/Linux (HTML menu bar inside the window content area, with a native-menu fallback option for users who prefer it). The plugin's value-add is a *declarative menu reconciler* — JSON schema diffed against the live `Menu` tree — not the imperative `setText`/`setEnabled`/`insert` calls.

**Status bar**: HTML across platforms. Adwaita's `AdwToolbarView` bottom slot, Win 11's status-strip pattern, macOS HUD-style at the bottom. CSS-only; respects platform tokens.

**Sidebar**: HTML with platform tokens. macOS — translucent via `NSVisualEffectMaterial::Sidebar` applied to the host window, with HTML laid out at the left edge transparent so vibrancy shows through. Or App-Store-safe `backdrop-filter: blur(50px) saturate(180%)`. Windows — tokens for the Fluent 2 navigation pane. Linux — Adwaita `--sidebar-bg-color` + `AdwNavigationSplitView` semantics.

**File / folder / save dialogs**: Native via **`@tauri-apps/plugin-dialog`** (already exists, mature, supports the `xdg-portal` feature on Linux v2.5+ for portal-based dialogs in Flatpak/Snap). Don't reinvent; depend on it.

**Slide-out sheets**: HTML. macOS — slide from top via spring animation (`response: 0.5, dampingFraction: 1.0` reverse-engineered iOS pattern, expressed as `cubic-bezier(0.16, 1, 0.3, 1)` 400ms or via Motion One spring). Windows — Fluent enter `decelerateMid` 250ms. Linux — Adwaita `AdwDialog` semantics. `role="dialog"`, `aria-modal="true"`, `inert` on background.

**Resizable panes**: HTML. Pointer-events on draggable separators; persistent layout via `tauri-plugin-window-state` + per-pane localStorage. Honor `prefers-reduced-motion` on snap-to-position transitions.

**Toasts**: HTML. Adwaita `AdwToast` bottom-stacked semantics, Fluent 2 right-stacked, macOS HUD center-bottom. Single timer-driven dismissal with hover-pause. Use `aria-live="polite"`.

**Tooltips**: HTML, headless from Floating UI. Honor system tooltip-delay setting where exposable (~500ms default). `role="tooltip"` + `aria-describedby` linking.

**Context menus**: Native via `tauri::menu::Menu::popup()` on macOS (VoiceOver/menu-rotor integration mandatory). Hybrid on Windows/Linux — HTML for in-app needs (e.g., editor right-click), native for system-shaped contexts. The plugin should expose both APIs and let consumers choose.

**Popups / popovers**: HTML headless via Floating UI; CSS Anchor Positioning where the webview supports it (WebView2 ✅, WKWebView 17.4+ ✅, WebKitGTK 2.46+ ⚠️ partial).

**Toolbar**: HTML. macOS unified-toolbar + segmented-control style; Win 11 command-bar pattern; Adwaita `AdwHeaderBar` start/center/end slot.

**Tree view**: HTML virtualized with `@tanstack/*-virtual`. Flatten on render; `aria-tree` + `aria-treeitem` + `aria-expanded`. Keyboard: arrow keys, Home/End, type-ahead (the latter is critical and frequently missed).

**List view**: HTML virtualized. `role="listbox"` for selection lists, plain `<ul>` semantics for navigation lists. Multiple selection via `aria-multiselectable`. Honor platform conventions — Cmd+A on macOS, Ctrl+A on Windows/Linux.

**Progress bars**: HTML. Determinate via CSS `width` transition; indeterminate via CSS animation (no JS). macOS pinstripe/aqua, Win 11 Fluent gradient, Adwaita flat. `<progress>` element preferred for accessibility unless styling requirements force a `role="progressbar"` `<div>`.

**Spinners**: HTML CSS-only. Platform-specific: macOS `NSProgressIndicator` style (12 lines fading in rotation), Win 11 ring spinner, Adwaita ring. ~24px default. `role="status"` + `aria-label`.

**Badges**: HTML CSS-only.

**Native icon library**: See "Icon strategy" above. Layered runtime resolution.

**System tray**: Native via `tauri::tray::TrayIconBuilder` (built into Tauri 2 core, not a separate plugin). Wrap with a declarative API (the same JSON reconciler pattern as menus). Linux quirks: requires `libayatana-appindicator` or `libappindicator3`; tooltip largely unsupported; menu can't be removed once set (only mutated). Wayland flakiness (Issue #14234) — document AppImage as the recommended Linux distribution format.

**Notifications**: Native via `tauri-plugin-notification`. Don't reinvent.

**Color pickers**: HTML across all three OSes. Native NSColorPanel / Win color dialog feel out-of-date and break theming. Headless via react-aria-components / Bits UI; style with platform tokens.

**Print dialogs**: Native via `window.print()` (each webview surfaces the OS print dialog). Don't try to wrap.

**Permission prompts**: Mix. Camera/microphone — native, platform-handled (browser-style consent in WebView2/WKWebView/WebKitGTK). Notification permission — Tauri-plugin-notification's flow. Filesystem — Tauri capabilities system (build-time, not runtime).

## Testing & QA: Lost Pixel matrix, Vitest Browser Mode for hover/focus, Iai over Criterion

**Visual regression**: GitHub Actions matrix `[ubuntu-latest, macos-latest, windows-latest]` running Playwright with **Lost Pixel OSS** as the engine. Skip Chromatic at this scope — its free tier (5K snapshots/month, Chrome only) is too narrow for three-OS coverage and the paid plans ($149–$649/mo) are unjustified for an open-source plugin without funding. Argos is the cheaper paid alternative if needed. Cap visual coverage to component states (~50–100 baselines), not full pages. Disable animations during snapshot capture with `page.addStyleTag` injecting `*,*::before,*::after { animation: none !important; transition: none !important; }`.

**Accessibility**: `@axe-core/playwright` with `withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa'])` per component. Storybook `@storybook/addon-a11y` for live development feedback. Playwright's `locator.ariaSnapshot()` + `toMatchAriaSnapshot()` (since v1.49) for accessibility-tree structural regression. Manual protocol per platform: VoiceOver (Cmd+F5) on macOS, NVDA (free, de facto standard) on Windows, Orca on GNOME. **Test macOS Tab navigation in both default and "Full Keyboard Access" modes** — the difference catches focus-trap bugs.

**Unit tests**: **Vitest 2.1+ with hybrid environments** — default `happy-dom` for speed, override `// @vitest-environment jsdom` per file when accessibility-tree assertions need spec compliance. Critical caveat: **neither happy-dom nor jsdom executes real CSS**, so `:hover` and `:focus-visible` style assertions are unreliable. For these — and they matter acutely for native feel — use **Vitest Browser Mode** (`@vitest/browser` with Playwright provider), which runs unit tests in a real browser. Use `@testing-library/react`, `@testing-library/svelte`, and `@testing-library/user-event` for keyboard-interaction tests.

**Rust microbenchmarks** are valuable for narrow paths only. Use **Criterion** for theme-detection cold-start (target sub-100µs), IPC serde at the Rust boundary (window-state, caption-button-rect, accent-color updates), color-space conversions if oklch↔sRGB is in Rust, and window-chrome operations (traffic-light positioning math, vibrancy state changes). **Don't benchmark anything that crosses the WebView boundary in Rust** — measure end-to-end with `performance.mark/measure` in JS instead. **Prefer Iai** (instruction-counting, virtualization-friendly) over Criterion on shared CI runners; Criterion's 5% default threshold is too tight under cloud noise. Reserve Criterion for self-hosted Linux runs where you want trend analysis with 10–15% PR-blocking thresholds.

**Mini app realism**: the proposed Calendar + Contacts + Calculator + Music Player + NotePad set is *excellent* and well-precedented (Apple Sample Code, GNOME Core, shadcn examples all use the same template). If forced to pick three, choose **Music Player** (best stress test for animations + vibrancy + system media keys), **Contacts** (split view + virtualized list + search), and **NotePad** (text input is where webview parity breaks first — `contenteditable` differs across WKWebView/WebView2/WebKitGTK in nontrivial ways). Mirror shadcn/ui's `examples/` folder structure in your docs site for instant developer recognition.

## Distribution & roadmap: Changesets-linked monorepo, Starlight docs, three releases

**Versioning**: Changesets with `linked: [["@native-ui/*"]]` in `.changeset/config.json` to keep all JS packages on the same major. Add `@changesets/changelog-github` for PR-linked changelogs. Use the `changesets/action@v1` GitHub Action to auto-open a "Version Packages" PR on merge to `main`.

**Polyglot Rust+JS sync**: there's no native tool. Best pattern (per Luke Hsiao's polyglot blog post): treat the npm `package.json` as canonical, add a `private: true` proxy `package.json` next to the Rust `Cargo.toml` so changesets sees it, and run a sync script after `changeset version` that copies the version from the proxy `package.json` into `Cargo.toml`. Then `pnpm changeset publish && cargo publish -p tauri-plugin-native-ui`. Mirror Tauri's own pattern: `tauri-plugin-X@2.x` ⇆ `@native-ui/*@2.x` major-aligned, patches drift independently.

**Docs site**: **Starlight on Astro** — zero-JS-by-default, built-in Pagefind search (no infra), best-in-class i18n, matches Tauri's own docs ethos. Astro Content Collections + Zod schemas give typed frontmatter. Skip Nextra (too heavy, v3→v4 breaking) and Fumadocs (single-maintainer risk).

**Roadmap suggestion** (the user asked for full design not phased MVP, but the cuts above imply a release sequence regardless):

- **v0.x — chrome-only**: title bar + traffic lights + Mica/vibrancy + declarative menu/tray reconciler + theme detection + tokens + icon registry. React adapter only. macOS + Windows. Ship without a single HTML widget. **This alone fills the largest gap in the Tauri ecosystem.**
- **v1.0 — components**: ~15 components (the chrome-adjacent ones: status bar, sidebar, sheets, panes, toasts, tooltips, context menus, popups, toolbar, progress, spinners, badges, plus tree and list view with virtualization). Linux Adwaita-only. React adapter. Kitchen-sink demo + 2 mini apps (Music Player, NotePad).
- **v2.0 — ecosystem**: Svelte adapter (or community-maintained), remaining components, full mini-app set, KDE/Breeze graceful fallback.

This sequencing is what gives the project a real chance of surviving past 24 months without burning out the maintainer.

## Named risks and mitigations

**Risk 1 — Win 11 Snap Layouts is the biggest engineering risk.** Mitigation: Allocate one full month for the native HWND subclass + JS↔Rust button-rect IPC. Reference Microsoft Terminal's wndproc (microsoft/terminal#9443) and grassator/win32-window-custom-titlebar as canonical implementations. Ship a Win+Z keystroke fallback (the `tauri-plugin-decorum` workaround) for users who don't enable the proper subclass. Plan to upstream the fix to tao if the architecture lands cleanly.

**Risk 2 — macOS Mac App Store ineligibility.** Mitigation: Make `macOSPrivateApi` opt-in per feature with a build-time warning. Ship a "safe mode" that uses CSS `backdrop-filter` instead of `NSVisualEffectView`. Document App Store eligibility per feature in the docs site (a matrix). Code-sign with `Developer ID Application` for Notarized direct-distribution by default.

**Risk 3 — Solo-maintainer burnout on OS major releases.** Mitigation: Recruit at least one co-maintainer per platform before v1.0. Set explicit "support window" — newest macOS, newest macOS−1; Win 11 22H2+, Win 10 22H2; GNOME 46+ Adwaita. Anything outside the window is "best-effort". Automate visual-regression baseline regeneration so a `release/baselines` GitHub Actions workflow refreshes captures on demand.

**Risk 4 — Linux fragmentation consumes disproportionate effort.** Mitigation: Adwaita-first, KDE-tolerated, others-best-effort. Document this prominently. Rely on `ashpd` for portal-based detection — it's the only sustainable path. Don't try to render a fake KWin titlebar; respect SSD when DE = KDE. Skip translucency on Linux entirely unless a contributor wants to maintain the KWin blur path.

**Risk 5 — WebKitGTK rendering bugs invalidate component fidelity.** Mitigation: Pre-test each component on the *oldest* WebKitGTK version you intend to support (4.1 baseline ≈ Safari 16.4 features). Avoid `backdrop-filter`, use solid translucent colors. Avoid hairline 1px borders (Wayland fractional scaling makes them blurry); use 1.5–2px or `box-shadow` outlines.

**Risk 6 — Dual React + Svelte target doubles maintenance with limited ROI.** Mitigation (preferred): drop Svelte 5 from v1; revisit as v2.x or community-maintained adapter. Mitigation (alternate): Build the entire core on Zag.js state machines so React and Svelte adapters are <1KB wrappers each. Accept that the API will be slightly less idiomatic in both frameworks. Either way, do *not* hand-translate every component twice.

**Risk 7 — Icon licensing accidentally violated.** Mitigation: Bundle only Lucide (ISC), Fluent UI System Icons (MIT), Phosphor (MIT), and optionally Adwaita SVGs (LGPL-3 OR CC-BY-SA-3). Quote the SF/Segoe EULAs verbatim in `THIRD_PARTY_LICENSES.md`. Use `document.fonts.check` for runtime detection of system-installed proprietary fonts. Never check Apple or Microsoft icon assets into git.

**Risk 8 — macOS global menu bar API latency from JS-side mutation.** Mitigation: Build the declarative reconciler so consumers describe the menu as a JSON tree; the reconciler diffs against the live `Menu` and issues only the minimal `set_text`/`insert`/`remove` calls. Build menu once; mutate items in place. Profile with Criterion (Rust-side) and `performance.measure` (JS-side) to keep mutation under 16ms (one frame).

**Risk 9 — Tauri core absorbs your features.** The Tauri team has already absorbed `window-vibrancy`, `window-shadows`, `tauri-plugin-context-menu` into core. The decorum author explicitly plans for obsolescence. **Mitigation:** position the plugin as the higher-level orchestrator (declarative menu/tray, theme tokens, icon registry, component library) rather than the low-level chrome wrapper. If Tauri ships native traffic-light positioning in 2.7+, your plugin should consume the new API rather than compete with it.

**Risk 10 — Snap/Flatpak sandboxing breaks plugin features on Linux.** Mitigation: Use `ashpd` for all desktop integrations (portal-based, sandbox-safe). Document Flatpak permissions required. Test `.deb`, AppImage, and Flatpak as the three Linux distribution targets; AppImage is the most reliable for system tray on Wayland.

## Bottom line

Build the version of this project where **window chrome is genuinely native, the design system is genuinely open, and the framing is "OS-flavored shadcn for Tauri 2"**. Ship macOS + Windows + Adwaita-Linux with a React adapter first; treat Svelte 5 as a v2.x target; never claim cross-DE Linux parity. Lean on `tauri-plugin-dialog`, `tauri-plugin-notification`, `tauri::tray`, and `tauri::menu` as peer dependencies — your value is *coordination*, not *core functionality*. Use Zag.js state machines for behavior; Tailwind 4 `@theme` for tokens; Style Dictionary 4 for the W3C DTCG build; Lucide + Fluent UI System Icons + Phosphor for icons; Motion One for spring physics; View Transitions API for page transitions; Vitest + Lost Pixel + Playwright + axe-core for testing; Changesets-linked + Starlight for distribution. Budget a full month for Win 11 Snap Layouts and another month for macOS traffic-light edge cases. Recruit a co-maintainer before v1.0. **Don't chase the uncanny valley.**