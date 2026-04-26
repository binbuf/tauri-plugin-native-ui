---
status: draft
---

# 11 — Accessibility

## Posture

Accessibility is a *hard requirement*, not a v2 nice-to-have. Every public component must:

- Pass `axe-core` with `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` rule sets.
- Be operable by keyboard alone for every primary interaction.
- Be navigable by VoiceOver (macOS), NVDA (Windows), and Orca (Linux) — manual testing per OS each release.
- Honor `prefers-reduced-motion`, `prefers-color-scheme`, and `forced-colors: active`.
- Use real semantic elements (`<button>` not `<div role="button">`) wherever possible.

Per [03-platform-macos.md § VoiceOver](./03-platform-macos.md#menu-bar) and [10-components.md](./10-components.md): we do not ship HTML facsimile of menus/menubars/context menus on macOS because VoiceOver expects real `NSMenu`. This is a *correctness* decision, not a stylistic one.

## Screen reader matrix

| Platform  | Screen reader                | How to test                                                               |
|-----------|------------------------------|---------------------------------------------------------------------------|
| macOS     | VoiceOver                    | Cmd+F5 to toggle. Use rotor (VO+U) to navigate landmarks/buttons/forms.   |
| Windows   | NVDA (free, de facto)        | NVDA from nvaccess.org. Speech viewer + DOM inspector built-in.           |
| Windows   | Narrator (built-in)          | Win+Ctrl+Enter. Test as a secondary check.                                |
| Linux     | Orca                         | `orca --enable` on GNOME. Less battle-tested than VoiceOver/NVDA.         |

A manual SR audit is part of every minor release. CI runs `axe-core` automated checks but SR-driven checks need a human.

## Keyboard requirements

- **Tab order** is reading order. Skip the chrome (titlebar / window controls) by default; consumer apps can include it via `tabIndex` if they want.
- **macOS Tab navigation** has two modes: default (Tab cycles only links + form fields) and "Full Keyboard Access" (Tab cycles all interactive elements). Test both. The difference catches focus-trap bugs.
- **Focus visible** uses `:focus-visible`, never `:focus` for visible rings. Default ring uses `outline` (works in `forced-colors: active`).
- **Esc** closes any open transient overlay (popover, sheet, context menu, dialog).
- **Type-ahead** is required on tree view, list view, menu, and combobox. Frequently missed.
- **Platform conventions**:
  - macOS: Cmd+A select-all, Cmd+W close window, Cmd+Q quit, Cmd+, preferences.
  - Windows/Linux: Ctrl+A, Alt+F4 (Win) / Ctrl+W (Linux), Ctrl+Q.
- The plugin's `MenuSchema` `accelerator: 'auto'` (planned for v1) handles Cmd↔Ctrl mapping.

## ARIA patterns

For each component (chrome MVP first, v1 catalog later):

| Component         | Role / pattern                                                    |
|-------------------|-------------------------------------------------------------------|
| `<Titlebar>`      | `<header role="banner">`                                          |
| `<WindowControls>` | `<div>` of `<button aria-label="Minimize|Maximize|Close">`        |
| `<TrafficLights>` | Native (real `NSButton`s). HTML variant: same as WindowControls.  |
| `<MenuBar>`       | `role="menubar"` → `role="menuitem"` w/ `aria-haspopup="menu"` → `role="menu"` → `role="menuitem"` |
| `<Toast>` (v1)    | `role="status"` for soft, `role="alert"` for assertive            |
| `<Tooltip>` (v1)  | `role="tooltip"` linked via `aria-describedby`                    |
| `<Popover>` (v1)  | `role="dialog"` if modal-shaped, `aria-modal="false"` for non-modal |
| `<Sheet>` (v1)    | `role="dialog"`, `aria-modal="true"`, body `inert` while open     |
| `<TreeView>` (v1) | `role="tree"` → `role="treeitem"` w/ `aria-expanded`, `aria-level`, `aria-selected` |
| `<ListView>` (v1) | `role="listbox"` w/ `aria-multiselectable` for multi-select       |

## Color / contrast

- Light text on `--nui-color-bg` must meet 4.5:1 (WCAG AA) for normal text, 3:1 for large text.
- Dark mode tokens are tested separately.
- `forced-colors: active` (high contrast) overrides — see [08-theming.md § high contrast](./08-theming.md#high-contrast--forced-colors). System colors (`Canvas`, `CanvasText`, `Highlight`, `ButtonFace`, etc.) are used for chrome and primitives.

The token build (`packages/tokens/build.config.ts`) includes a contrast-check action that fails if any text token pair drops below threshold. Runs on PR.

## Reduced motion

- CSS media query `prefers-reduced-motion: reduce` collapses durations to `1ms` (not `0` or absent — see [08-theming.md § reduced motion](./08-theming.md#reduced-motion)).
- JS-side `useReducedMotion()` hook informs Motion One spring/View Transitions opt-out.
- Spring-driven animations replace with linear or skip the animation entirely.

## Testing strategy

### Automated

- `@axe-core/playwright` runs against every kitchen-sink page and every storybook (when added). Configured in `playwright.config.ts`:
  ```ts
  await new AxeBuilder({ page })
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"])
    .analyze();
  ```
- Vitest Browser Mode tests use `@testing-library/user-event` for keyboard interaction.
- Playwright's `locator.ariaSnapshot()` + `toMatchAriaSnapshot()` (v1.49+) captures a11y-tree structural regressions per kitchen-sink page.

### Manual

A pre-release a11y protocol per platform:

1. **macOS / VoiceOver:** Open kitchen-sink. Cmd+F5. Walk every page using arrow-only nav. Verify rotor categories list expected landmarks/buttons/forms. Confirm the global menu bar navigates with ⌃F2. Confirm focus rings are visible.
2. **Windows / NVDA:** Open kitchen-sink. Start NVDA. Tab through every page. Verify NVDA announces button names, dialog titles, listbox selection counts. Test Forced Colors mode (Win+Ctrl+C).
3. **Linux / Orca on GNOME:** Open kitchen-sink. Start Orca. Tab through. Verify chrome custom + native paths.

Document findings in `docs/site/a11y/audit-{date}.md`.

## Specific platform a11y notes

### macOS

- Custom HTML menus break `VO+M` and ⌃F2. We don't ship them.
- Custom titlebar must not break window menu (⌘+\` cycles windows).
- VoiceOver on iPad/Mac with mouse-pointer is a separate test surface; out of MVP.

### Windows

- Narrator + WebView2 works well — better than WinUI 3 hosted WebView2 (`microsoft-ui-xaml#8058`). All standard ARIA maps correctly through Chromium's UIA provider.
- Custom title bar must use `<button>` for caption buttons (not `<div role="button">`) — otherwise Narrator skips them.
- High contrast mode (Win + Ctrl+C) — verify no `box-shadow` for elevation; use `outline` for focus.

### Linux

- WebKitGTK exposes the DOM accessibility tree to AT-SPI; standard ARIA "just works". Less battle-tested than VoiceOver/Narrator; some ARIA patterns ship lingering bugs.
- AccessKit's Linux backend is less mature than Windows/macOS — we don't promise Orca parity.
- WCAG-compliant focus rings with Wayland fractional scaling: don't use 1px borders (blurry); use 1.5–2px or `box-shadow` with a focus ring `outline` outside.

## Out of scope

- Right-to-left support — out of MVP. Tokens are LTR-first; revisit in v1.x with `dir="rtl"` testing.
- Voice control (Dragon, macOS Voice Control) — not specifically tested in MVP. Component names and labels should make it usable; no special accommodations.
- Switch control / scanning interfaces — out of MVP.

## Open questions

- Whether to vendor `react-aria-components` for v1 component a11y (heavy, opinionated) vs. roll our own atop Zag.js (lighter, less battle-tested). Lean Zag-first; fall back to react-aria where Zag doesn't cover (e.g., Combobox autocomplete patterns).
- Whether to add `axe-core` checks at unit-test level (Vitest + jsdom) in addition to Playwright. Possible but slow; lean toward Playwright-only for now.
