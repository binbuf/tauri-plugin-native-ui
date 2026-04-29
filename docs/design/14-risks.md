---
status: draft
---

# 14 — Risks & Mitigations

The historical record on "native-feel" UI libraries is brutal:

- `gabrielbull/react-desktop` (~9.5k ⭐, the most-starred attempt) — abandoned for four years
- Photon — died 2018
- `react-photonkit` — died 2021
- `mclellac/adwaita-web` — Adwaita-in-HTML, vanilla JS, no framework adapters
- `agmmnn/tauri-controls` — multi-framework HTML window controls, **stagnant since August 2023**
- `clearlysid/tauri-plugin-decorum` (~300 ⭐) — *maintenance mode* as of Sept 2025; author plans for obsolescence in favor of Tauri core
- `microsoft/microsoft-ui-xaml` — Microsoft's own WinUI 3 ships, but Fluent React v9 is a *web aesthetic*, not Win32 chrome — won't satisfy "looks like a native Windows desktop app"

The pattern is consistent: **(1) exciting v0.x release, (2) ~18 months of slowing commits, (3) maintainer burnout when an OS major version (macOS 26 Liquid Glass, Win 11, GTK4) breaks half the components, (4) archive**.

This register names the specific risks for this plugin and the mitigations baked into the design.

## Risk 1 — Win 11 Snap Layouts is the largest engineering risk

**The problem:** Win 11's Snap flyout requires `WM_NCHITTEST` to return `HTMAXBUTTON`. Tauri's tao layer does not. Issue #4531 is open with no ETA. `tauri-plugin-decorum` sidesteps with a Win+Z keystroke, which is a workaround. Solving properly requires native HWND subclassing + a JS↔Rust button-rect-sync IPC channel.

**Mitigation:**
- Allocate **one full month** for the native HWND subclass implementation in [14-windows-snap-layouts task](../tasks/14-windows-snap-layouts.md).
- Reference Microsoft Terminal's wndproc (microsoft/terminal#9443) and `grassator/win32-window-custom-titlebar` as canonical implementations.
- Ship a Win+Z keystroke fallback (the `tauri-plugin-decorum` workaround) for users who don't enable the proper subclass. Behind a feature flag.
- Plan to upstream the fix to `tao` if the architecture lands cleanly.
- This is gated by `chrome: 'custom'`; in `chrome: 'native'` mode the OS handles everything.

## Risk 2 — macOS Mac App Store ineligibility

**The problem:** Apps using `macOSPrivateApi: true` (required for vibrancy / Liquid Glass) will pass notarization but be rejected from the Mac App Store.

**Mitigation:**
- Make `macOSPrivateApi` opt-in **per feature**, not at plugin scope.
- Build-time warning: if the host crate's `tauri` feature `macos-private-api` is on AND `Builder::safe_mode(false)`, emit a `cargo:warning=` message during `build.rs`.
- Ship a "safe mode" code path (`Builder::safe_mode(true)`) that uses CSS `backdrop-filter` instead of `NSVisualEffectView`.
- Document App Store eligibility per feature in the docs site (a matrix). Expand the matrix as features are added.
- Code-sign with `Developer ID Application` for Notarized direct-distribution by default.

## Risk 3 — Solo-maintainer burnout

**The problem:** Every prior project archived because one person tried to maintain three OSes × N components × annual major releases.

**Mitigation:**
- Recruit at least one co-maintainer per platform **before v1.0** (see [13-distribution.md § Co-maintainers](./13-distribution.md#co-maintainers)).
- Set explicit support window: newest macOS, newest macOS−1; Win 11 22H2+, Win 10 22H2; GNOME 46+ Adwaita. Anything outside is "best-effort".
- Automate visual-regression baseline regeneration so a `release/baselines` GitHub Actions workflow refreshes captures on demand. Avoid "manually walk every page on every release".
- Cap MVP scope tightly (chrome-only). Defer v1.0 component catalog. Ship v0.1.0 with chrome alone, prove the plugin survives one OS-major cycle, then add components.

## Risk 4 — Linux fragmentation consumes disproportionate effort

**The problem:** GNOME CSD ≠ KDE SSD ≠ XFCE conventions. There is no "Linux native look." If you `decorations: false` globally, KDE users get a weird decoration-less window and GNOME users get the expected behavior.

**Mitigation:**
- **Adwaita-first**, KDE-tolerated, others-best-effort. Document prominently.
- Detect `XDG_CURRENT_DESKTOP`; only call `gtk_window.set_titlebar(None)` when DE ∈ {GNOME, Pantheon, Cinnamon, Budgie}. Leave SSD intact on KDE.
- Don't render a fake KWin titlebar — Vivaldi/Discord forums are full of complaints from this pattern.
- Use `ashpd` (sandbox-safe portals) for theme/accent/contrast detection. Never `gsettings` outside a sandbox.
- Skip translucency on Linux entirely unless a contributor maintains the KWin blur path.

## Risk 5 — WebKitGTK rendering bugs

**The problem:** WebKitGTK 4.1 lags Safari/Chromium by 12–24 months on CSS features and has documented `backdrop-filter` rendering bugs (WebKit #169988, #217476, #269953) that produce artifacts on the very feature you'd use to simulate Mica/vibrancy.

**Mitigation:**
- Pre-test each component on the *oldest* WebKitGTK version intended (4.1 ≈ Safari 16.4 features).
- Avoid `backdrop-filter` on Linux — use solid translucent colors instead.
- Avoid 1px hairline borders (Wayland fractional scaling makes them blurry); use 1.5–2px or `box-shadow` outlines.
- Document Linux as a "best-effort tier" in the README so consumers don't expect parity.

## Risk 6 — Dual React + Svelte target doubles maintenance with limited ROI

**The problem:** 3 OSes × 2 frameworks × 25 components × 2 themes = 300+ baseline visual-regression captures *minimum*. Bits UI is Svelte-only. Radix is React-only. react-aria is React-only. There is no library that gives you a polished base in *both* frameworks; you sign up to translate every behavior. Look at how Ark UI itself runs: their Svelte adapter routinely lags the React one by weeks-to-months.

**Mitigation (preferred):** Drop Svelte 5 from MVP and v1.0. Treat as v2.x or community-maintained adapter. The biggest scope cut on offer; accept it.

**Mitigation (alternate):** Build the entire core on Zag.js state machines (`@native-ui/core`) so React and Svelte adapters are <1KB wrappers each. API will be slightly less idiomatic in *both* frameworks. Either way, do not hand-translate every component twice.

## Risk 7 — Icon licensing accidentally violated

**The problem:** SF Pro / SF Symbols / Segoe UI Variable / Segoe Fluent Icons cannot be redistributed. Easy to accidentally bundle one (e.g., committing a glyph extracted from SF Symbols app, exporting a Segoe icon as SVG).

**Mitigation:**
- Bundle only Lucide (ISC), Fluent UI System Icons (MIT, microsoft/fluentui-system-icons), Phosphor (MIT), and optionally Adwaita SVGs (LGPL-3 OR CC-BY-SA-3).
- Quote the SF/Segoe EULAs verbatim in `THIRD_PARTY_LICENSES.md`.
- Use `document.fonts.check()` for runtime detection of system-installed proprietary fonts — never bundle.
- **Never check Apple or Microsoft icon assets into git.** Reviewers and contributors must reject any PR that adds files matching `SF*.svg`, `Segoe*.svg`, `*sf-symbol*`, `*segoe-fluent*`, or similar. See `THIRD_PARTY_LICENSES.md` for the full EULA quotes.

## Risk 8 — macOS global menu bar API latency from JS-side mutation

**The problem:** Every property setter in `tauri::menu` is an asynchronous IPC roundtrip. Rebuilding a 50-item menu structure has perceptible latency (>16ms — one frame).

**Mitigation:**
- Build the [declarative reconciler](./07-menu-and-tray.md) so consumers describe the menu as a JSON tree; the reconciler diffs against the live `Menu` and issues only the minimal `set_text`/`insert`/`remove` calls.
- Build menu once; mutate items in place. Avoid full recreation paths.
- Profile with Criterion (Rust-side) and `performance.measure` (JS-side) to keep mutation under 16ms (one frame). See [12-testing.md § benchmarks](./12-testing.md#rust-benchmarks).

## Risk 9 — Tauri core absorbs your features

**The problem:** The Tauri team has already absorbed `window-vibrancy`, `window-shadows`, `tauri-plugin-context-menu` into core. The decorum author explicitly plans for obsolescence: *"I hope the core team incorporates all these within Tauri and I look forward to making this plugin obsolete."*

**Mitigation:**
- Position the plugin as the **higher-level orchestrator** (declarative menu/tray, theme tokens, icon registry, component library) rather than the low-level chrome wrapper.
- If Tauri ships native traffic-light positioning in 2.7+, the plugin **consumes the new API** rather than competing with it. See [06-chrome-modes.md § Migration](./06-chrome-modes.md#migration--compatibility).
- The two-chrome-mode contract is the differentiator that survives Tauri-core absorption — it's a *contract*, not a *low-level wrapper*.

## Risk 10 — Snap/Flatpak sandboxing breaks plugin features on Linux

**The problem:** Sandboxed Linux distributions can't access `gsettings`, can't run arbitrary commands, can't access the system tray on Wayland in some `.deb` builds.

**Mitigation:**
- Use `ashpd` for all desktop integrations — portal-based, sandbox-safe.
- Document Flatpak permissions required.
- Test `.deb`, AppImage, and Flatpak as the three Linux distribution targets; AppImage is most reliable for system tray on Wayland (Issue #14234).

## Risk 11 — Uncanny valley applies acutely to four chrome surfaces

**The problem:** The "uncanny valley" trap applies most acutely to:
1. **Title bar** — people *will* notice when traffic lights jump on theme change.
2. **Context menus** — VoiceOver and Narrator integration breaks when these are HTML.
3. **macOS global menu bar** — this *is* the system menu bar; it cannot be replaced by HTML.
4. **Rubber-band scroll** — cannot be replicated faithfully in WKWebView CSS.

**Mitigation:**
- Title bar: real AppKit traffic lights on macOS (not HTML); `NSWindowDelegate` for dynamic re-positioning. See [03-platform-macos.md](./03-platform-macos.md) and [10-components.md § TrafficLights](./10-components.md#trafficlights).
- Context menus: native via `tauri::menu::Menu::popup()` on macOS. Hybrid on Win/Linux. See [07-menu-and-tray.md](./07-menu-and-tray.md).
- macOS global menu bar: native via `tauri::menu`. The plugin's declarative reconciler is the value-add. See [07-menu-and-tray.md § macOS](./07-menu-and-tray.md#macos).
- Rubber-band scroll: don't try to simulate. Document as "OS-native; use `overscroll-behavior: none` if you really need to opt out, but understand the constraint." See [03-platform-macos.md § hard problems](./03-platform-macos.md#hard-problems).

## Risk 12 — macOS major version breaks half the components

**The problem:** macOS 26 (Tahoe) introduced "Liquid Glass" and required a new `tauri-plugin-liquid-glass`. Each platform major breaks ≥10% of components. Solo maintainer survives one major cycle, burns out on the second (historical pattern).

**Mitigation:**
- Pin objc2 ≥ 0.6 (current ecosystem version with `define_class!` for `NSWindowDelegate`).
- For Liquid Glass: `window-vibrancy 0.6.x` exposes `NSGlassEffectView` — same private-API caveat as vibrancy. Plugin treats Liquid Glass as a `chrome.applyBackdrop({ type: 'liquid-glass' })` opt-in.
- Set up the GitHub Actions matrix with `macos-latest` AND `macos-13` AND `macos-14` to catch divergence early.
- Co-maintainer for macOS specifically — *especially* the macOS 26+ surface.

## Risk 13 — Permissions footgun

**The problem:** Tauri's capability system is granular but consumers often accept `default` or `*` and don't realize the security implications.

**Mitigation:**
- `default` permission set is read-only — no `chrome.applyTitleBar`, no menu/tray mutation. Consumers explicitly opt into `allow-chrome`, `allow-menu-mutate`, `allow-tray-mutate`.
- Document each permission's threat model in `permissions/*.toml` (Tauri renders these in `tauri permission ls` and the docs).
- Refuse `**` blanket grants in our example `tauri.conf.json` files.

## Risk 14 — IPC schema drift between Rust and TS

**The problem:** `models.rs` and `@native-ui/tauri` types must stay aligned. A drift means runtime errors that bypass type checking.

**Mitigation:**
- TS types are the single source of truth for JS consumers; `models.rs` is hand-maintained to match.
- A `pnpm check:ipc` script in CI calls `cargo run --bin dump-models` (which serializes one example of every Rust type to JSON) and TS's `zod` schemas validate. Failure blocks merge.
- Revisit `ts-rs` / `specta` if surface grows past ~20 types.

## Risk 15 — Custom-chrome menu bar breaks on platform mute

**The problem:** Platform mute / accessibility shortcuts (Alt to focus menu on Win/Linux, ⌃F2 on macOS) interact differently with HTML menu bars vs native ones.

**Mitigation:**
- macOS: never ship an HTML menu bar. The global menu is real. ⌃F2 works.
- Windows: HTML `<MenuBar>` listens for Alt-up to focus the bar (matching Win convention). F10 also focuses.
- Linux Adwaita: Alt-up follows the GNOME convention.
- Test all three SR/keyboard paths in the manual a11y protocol — see [11-accessibility.md § Manual](./11-accessibility.md#manual).
