---
status: draft
---

# 08 — Theming

## Token pipeline

W3C DTCG JSON in `packages/tokens/tokens/` → Style Dictionary 4 build → CSS variables in `packages/tokens/dist/css/` + JS objects in `packages/tokens/dist/js/`.

```
packages/tokens/
├── tokens/
│   ├── color/
│   │   ├── base.json          # neutrals, alpha
│   │   ├── light.json         # light scheme palette
│   │   ├── dark.json          # dark scheme palette
│   │   └── accent.json        # accent palette (mac/win/linux variants)
│   ├── typography/
│   │   ├── families.json      # font stacks per platform
│   │   ├── scale.json         # size + line-height scale
│   │   └── weight.json
│   ├── space.json             # 4px-grid scale
│   ├── radius.json            # corner radii (platform-specific)
│   ├── shadow.json            # elevation scale
│   ├── motion/
│   │   ├── duration.json      # 50/100/150/200/250/300/400/500ms
│   │   └── easing.json        # platform curves (Fluent decelerateMid, etc.)
│   └── platform/
│       ├── macos.json         # macOS-specific overrides
│       ├── windows.json       # Windows-specific overrides
│       └── linux-adwaita.json # Adwaita overrides
├── build.config.ts            # Style Dictionary config
├── dist/                      # generated; gitignored
│   ├── css/
│   │   ├── tokens.css         # base + light + dark
│   │   ├── platform-macos.css
│   │   ├── platform-windows.css
│   │   └── platform-linux-adwaita.css
│   └── js/
│       └── tokens.js          # typed token tree (TS via .d.ts)
└── package.json
```

`@native-ui/tokens` exports both:

- A side-effect import for CSS: `import "@native-ui/tokens/css";`
- A typed JS object: `import { tokens } from "@native-ui/tokens";`

## Variable naming

All variables are prefixed `--nui-`. Categories:

| Prefix              | Examples                                                                    |
|---------------------|-----------------------------------------------------------------------------|
| `--nui-color-*`     | `--nui-color-bg`, `--nui-color-fg`, `--nui-color-muted`, `--nui-color-hairline` |
| `--nui-window-*`    | `--nui-window-bg`, `--nui-window-radius`                                    |
| `--nui-headerbar-*` | `--nui-headerbar-bg`, `--nui-headerbar-fg`                                  |
| `--nui-card-*`      | `--nui-card-bg`, `--nui-card-fg`                                            |
| `--nui-sidebar-*`   | `--nui-sidebar-bg`                                                          |
| `--nui-accent`      | rgba; channels also: `--nui-accent-r`, `--nui-accent-g`, `--nui-accent-b`   |
| `--nui-font-*`      | `--nui-font-sans`, `--nui-font-mono`                                        |
| `--nui-text-*`      | `--nui-text-xs`, `--nui-text-sm`, `--nui-text-md`, `--nui-text-lg`, `--nui-text-xl` |
| `--nui-space-*`     | `--nui-space-1` through `--nui-space-12` (4px grid)                         |
| `--nui-radius-*`    | `--nui-radius-sm`, `--nui-radius-md`, `--nui-radius-lg`                     |
| `--nui-shadow-*`    | `--nui-shadow-sm`, `--nui-shadow-md`, `--nui-shadow-lg`                     |
| `--nui-duration-*`  | `--nui-duration-50` through `--nui-duration-500`                            |
| `--nui-ease-*`      | `--nui-ease-decelerate`, `--nui-ease-accelerate`, `--nui-ease-standard`, `--nui-ease-spring` |
| `--nui-dim-opacity` | (Adwaita)                                                                   |

Platform overrides apply via attribute selectors:

```css
:root[data-platform="macos"]   { --nui-window-radius: 10px; --nui-font-sans: -apple-system, "SF Pro Text", system-ui, sans-serif; }
:root[data-platform="windows"] { --nui-window-radius: 8px;  --nui-font-sans: "Segoe UI Variable Text", "Segoe UI", "Inter Variable", system-ui, sans-serif; }
:root[data-platform="linux"][data-de="gnome"] { --nui-window-radius: 12px; --nui-font-sans: "Cantarell", "Inter Variable", system-ui, sans-serif; }
```

Color-scheme overrides:

```css
:root[data-color-scheme="light"] { --nui-color-bg: #fff; --nui-color-fg: #1c1c1e; ... }
:root[data-color-scheme="dark"]  { --nui-color-bg: #1c1c1e; --nui-color-fg: #fff; ... }
```

`bootstrap()` sets all three: `data-platform`, `data-de` (Linux only), and `data-color-scheme`.

## Tailwind 4 integration

Tailwind 4's `@theme` directive ingests CSS variables directly:

```css
/* examples/kitchen-sink-react/src/styles.css */
@import "tailwindcss";
@import "@native-ui/tokens/css";

@theme {
  --color-bg: var(--nui-color-bg);
  --color-fg: var(--nui-color-fg);
  --color-accent: var(--nui-accent);
  --font-sans: var(--nui-font-sans);
  --radius-window: var(--nui-window-radius);
  --duration-50: var(--nui-duration-50);
  /* ... */
}
```

The plugin's component CSS uses raw `var(--nui-*)` references (no Tailwind dependency in `packages/react/`). Tailwind is consumer-only.

## Subscription pattern

The Rust side detects per-platform (see [03-platform-macos.md § Accent color](./03-platform-macos.md#accent-color), [04-platform-windows.md § Accent color](./04-platform-windows.md#accent-color), [05-platform-linux.md § Theme / accent / contrast detection](./05-platform-linux.md#theme--accent--contrast-detection-via-ashpd)) and emits Tauri events.

The React adapter wraps these in hooks:

```ts
// packages/react/src/hooks/use-theme.ts
export function useTheme(): "light" | "dark" {
  const [scheme, setScheme] = useState<"light" | "dark">(() => /* initial from data-color-scheme */);
  useEffect(() => {
    const unlisten = listen<{ scheme: "light" | "dark" }>("native-ui://theme-changed", (e) => {
      setScheme(e.payload.scheme);
      document.documentElement.dataset.colorScheme = e.payload.scheme;
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);
  return scheme;
}
```

Same pattern for `useAccent()`, `useReducedMotion()`, `useContrast()`.

A higher-level `<ThemeProvider>` component subscribes once at the app root and exposes the values via React context. Internally it just wraps the four hooks.

## Initial values: avoid runtime token computation

A naive impl computes the initial scheme/accent/contrast from JS at boot (`themeGet()` → `setState`). This costs **5–15ms cold-start** in WKWebView and produces a flash-of-wrong-theme before subscription updates.

Instead:

1. The Rust plugin's `setup()` reads the values *synchronously* on the main thread.
2. It calls into the WebView via `eval(...)` or a startup-time injection script (`tauri::WebviewWindow::eval`) to set `<html data-color-scheme="..." data-accent-r="..." ...>` *before* the page loads.
3. JS reads the dataset on first paint — no flash.
4. Subscriptions kick in via Tauri events for subsequent changes.

This requires writing the bootstrap script before the URL loads, via `WebviewWindowBuilder::initialization_script(...)`. The plugin's `setup()` injects this script.

## Motion

### Durations and easings

Per-platform defaults sourced from Fluent 2 motion tokens (Microsoft) and Apple HIG patterns:

```css
:root {
  /* Durations — from Fluent 2 */
  --nui-duration-50: 50ms;
  --nui-duration-100: 100ms;
  --nui-duration-150: 150ms;
  --nui-duration-200: 200ms;
  --nui-duration-250: 250ms;
  --nui-duration-300: 300ms;
  --nui-duration-400: 400ms;
  --nui-duration-500: 500ms;

  /* Easings — Fluent decelerateMid for entrances, accelerateMid for exits */
  --nui-ease-decelerate: cubic-bezier(0.1, 0.9, 0.2, 1);
  --nui-ease-accelerate: cubic-bezier(0.7, 0, 1, 0.5);
  --nui-ease-standard:   cubic-bezier(0.33, 0, 0.67, 1);

  /* macOS spring — reverse-engineered iOS pattern */
  --nui-ease-spring: cubic-bezier(0.16, 1, 0.3, 1);
}
```

For ≤400ms UI animations, use CSS `transition` / `@keyframes` with these tokens. Reserve **Motion One's `spring()` generator** (~4KB framework-agnostic) for genuinely physics-driven cases — drag-to-dismiss sheets, swipe gestures, popover positioning during scroll. Don't use Motion One for everything.

### Reduced motion

When `prefers-reduced-motion: reduce` is true (CSS) or `useReducedMotion()` returns true (JS), animation durations should drop to **`1ms`** rather than be removed. Removing transition properties breaks event timing (`transitionend` never fires); keeping the transition with 1ms duration preserves the event flow.

```css
@media (prefers-reduced-motion: reduce) {
  :root {
    --nui-duration-50: 1ms;
    --nui-duration-100: 1ms;
    --nui-duration-150: 1ms;
    --nui-duration-200: 1ms;
    --nui-duration-250: 1ms;
    --nui-duration-300: 1ms;
    --nui-duration-400: 1ms;
    --nui-duration-500: 1ms;
  }
}
```

The Rust subscription is mostly redundant with CSS `prefers-reduced-motion`, but the JS-readable `useReducedMotion()` hook is useful for skipping JS-driven animations (Motion One, View Transitions).

## High contrast / forced colors

Detect via:

- CSS: `@media (forced-colors: active)`
- JS: `useContrast()` hook reads from the Rust-side detection (Win `SPI_GETHIGHCONTRAST`, macOS `accessibilityDisplayShouldIncreaseContrast`, Linux portal `contrast`)

In `forced-colors: active` mode:

- Don't use `box-shadow` for elevation. Renders as solid black on Windows.
- Use `outline` for focus rings, not `box-shadow`.
- Use system color keywords in CSS (`Canvas`, `CanvasText`, `Highlight`, `HighlightText`, `LinkText`, `ButtonFace`, `ButtonText`).

```css
@media (forced-colors: active) {
  .nui-button {
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
  }
  .nui-button:focus-visible {
    outline: 2px solid Highlight;
  }
}
```

## Accent palette

Per [03-platform-macos.md](./03-platform-macos.md) and [04-platform-windows.md](./04-platform-windows.md), system accent is read natively and pushed as `--nui-accent`. Adwaita has a discrete 9-name palette which we mirror as well.

For derived values:

```css
:root {
  /* RGBA channels for alpha-mixing */
  --nui-accent-r: 53;
  --nui-accent-g: 132;
  --nui-accent-b: 228;
  --nui-accent-a: 1;

  --nui-accent: rgba(var(--nui-accent-r), var(--nui-accent-g), var(--nui-accent-b), var(--nui-accent-a));
  --nui-accent-bg: rgba(var(--nui-accent-r), var(--nui-accent-g), var(--nui-accent-b), 0.12);
  --nui-accent-bg-strong: rgba(var(--nui-accent-r), var(--nui-accent-g), var(--nui-accent-b), 0.24);
}
```

Components that want a tinted accent background can use `--nui-accent-bg` or `--nui-accent-bg-strong` rather than computing the rgba value themselves.

## Platform-default font stacks

```css
/* macOS */
:root[data-platform="macos"] {
  --nui-font-sans:
    -apple-system, BlinkMacSystemFont,
    "SF Pro Text", "SF Pro Display", system-ui, sans-serif;
  --nui-font-mono:
    "SF Mono", ui-monospace, "Menlo", "Monaco", monospace;
}

/* Windows */
:root[data-platform="windows"] {
  --nui-font-sans:
    "Segoe UI Variable Text", "Segoe UI",
    "Inter Variable", system-ui, sans-serif;
  --nui-font-mono:
    "Cascadia Mono", "Cascadia Code", "Consolas", ui-monospace, monospace;
}

/* Linux (Adwaita / GNOME-family) */
:root[data-platform="linux"][data-de="gnome"],
:root[data-platform="linux"][data-de="pantheon"] {
  --nui-font-sans:
    "Cantarell", "Inter Variable", "Noto Sans", system-ui, sans-serif;
  --nui-font-mono:
    "Source Code Pro", "DejaVu Sans Mono", ui-monospace, monospace;
}
```

For a high-fidelity Linux experience, a `gsettings` reader can override `--nui-font-sans` with the user's GTK font preference. Out of MVP. See [05-platform-linux.md § fonts](./05-platform-linux.md#fonts).

## Dark mode and `color-scheme`

Set `color-scheme: light dark;` on `:root` so form controls (`<input>`, `<select>`) inherit the system scheme. The plugin sets `data-color-scheme="light"` or `"dark"` on `<html>` based on the detected scheme; CSS toggles via attribute selector.

System form controls render with the right scheme automatically when `color-scheme` is set. Don't manually restyle native form controls — the consumer can choose to use components with explicit theming if they want full control.

## Open questions

- Whether to use OKLCH instead of sRGB for the palette (better perceptual uniformity for theme variants). Lean toward sRGB for MVP because Adwaita and Fluent both ship sRGB; revisit when shipping a "tinted" theme variant.
- Whether to expose the `tokens` JS object as a package export, or only as CSS. Both — JS is useful for component authors, CSS for consumer overrides.
- Whether the React adapter ships a `<TokensProvider>` that swaps the active token set (e.g., for storybook). Out of MVP.
