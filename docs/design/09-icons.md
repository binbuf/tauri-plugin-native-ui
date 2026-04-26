---
status: draft
---

# 09 — Icons

## Constraints first

The icon strategy is dictated by licensing reality:

- **SF Pro / SF Symbols cannot be redistributed.** Apple SF Font License: *"You may not embed the Apple Font in any software programs or other products."* SF Symbols license: *"You may not use SF Symbols — or glyphs that are substantially or confusingly similar — in your app icons, logos."* See [03-platform-macos.md § SF Pro](./03-platform-macos.md#sf-pro-and-sf-symbols).
- **Segoe UI Variable / Segoe Fluent Icons cannot be bundled.** Microsoft EULA: *"This license does not grant you the right to distribute or sublicense all or part of the Software to any third party."* `microsoft/microsoft-ui-xaml#7055` confirms Microsoft has refused relicense requests. See [04-platform-windows.md § Segoe](./04-platform-windows.md#segoe-ui-variable--segoe-fluent-icons).
- **Adwaita symbolic icons** are LGPL-3 OR CC-BY-SA-3.0 — bundleable but with attribution.

What we *can* bundle:

| Set                          | License | Count       | Notes                                                |
|------------------------------|---------|-------------|------------------------------------------------------|
| Lucide                       | ISC     | ~1,500      | Best general-purpose set; closest to Phosphor weight |
| Fluent UI System Icons       | MIT     | 5,700+      | Microsoft's *open* (not Segoe) icon family — SVG + TTF |
| Phosphor                     | MIT     | 1,500+      | Six weights; closest visual analog to SF Symbols     |
| Adwaita symbolic (subset)    | LGPL-3 OR CC-BY-SA-3 | ~120 (subset) | GNOME's standard set                                |

We bundle Lucide + Fluent UI System Icons + Phosphor by default. Adwaita is an opt-in additional dep for Linux-tinted apps.

## Layered runtime resolution

The `<Icon>` component resolves a name through this order:

1. **System font (when present and on the matching platform):**
   - macOS: try `font-family: -apple-system, "SF Pro Text"` with PUA codepoints. If `document.fonts.check('1em "SF Pro Text"')` fails or the rendered glyph is the fallback (we do not check pixel-by-pixel — we rely on `check()` returning `true` only when the system has the font), fall through.
   - Windows: try `document.fonts.check('1em "Segoe Fluent Icons"')`. Win 11 has it; Win 10 does not.
   - Linux: skip system fonts (no canonical icon font on Adwaita).
2. **Bundled platform-flavored set:**
   - On Linux with Adwaita opt-in: try the Adwaita SVG.
3. **Fallback to Phosphor SVG** (closest cross-platform shape language).
4. **Lucide SVG** as a last resort if Phosphor doesn't have a name.

Consumers can pin a specific layer with the `platform` prop:

```tsx
<Icon name="search" platform="auto" />     {/* default — layered */}
<Icon name="search" platform="mac" />      {/* skip system, use Phosphor regular weight (mac-flavored) */}
<Icon name="search" platform="win" />      {/* skip system, use Fluent UI System Icons */}
<Icon name="search" platform="linux" />    {/* skip system, use Adwaita if available, else Phosphor */}
<Icon name="search" platform="generic" />  {/* always Lucide */}
```

The `platform="auto"` default reads `getPlatform()` at import time.

## Name registry

A single registry maps logical names to per-platform sources. Naming follows kebab-case "logical" names; the registry handles the per-set translation.

```ts
// packages/icons/src/registry.ts (sketch)
export const registry: Record<string, IconEntry> = {
  search: {
    mac:     { font: { family: "SF Pro Text", char: "" }, svgFallback: "phosphor:magnifying-glass-regular" },
    win:     { font: { family: "Segoe Fluent Icons", char: "" }, svgFallback: "fluent:search_24_regular" },
    linux:   { svg: "adwaita:system-search-symbolic", svgFallback: "phosphor:magnifying-glass-regular" },
    generic: { svg: "lucide:search" },
  },
  // ~120 names in the registry for MVP — covering chrome essentials,
  // common app icons, menu predefined items, and tray defaults.
  ...
};
```

The registry is hand-curated. We don't try to mirror the full set of Phosphor / Lucide / Fluent — only the ~120 logical names a kitchen-sink + custom-chrome + menu-bar + tray app actually needs. New names are added on demand.

## SVG sprite for chrome

The titlebar, window controls, and menu bar use a small set of icons (~20: minimize, maximize, close, restore, traffic lights states, chevron, ellipsis, plus per-menu predefined items). These are bundled as a single SVG sprite included once in `bootstrap()`'s init script. Per-icon `<symbol>` IDs let `<use href="#nui-min" />` reference them without per-component imports.

Reasoning: chrome icons are always-on; tree-shaking-per-component creates a 20× HTTP fetch tax even when bundled. The sprite amortizes.

## `<Icon>` component (React MVP)

```tsx
// packages/icons/src/react/Icon.tsx (sketch)
import { resolve } from "../resolve";
import { getPlatform } from "@native-ui/react";

export interface IconProps {
  name: string;
  platform?: "auto" | "mac" | "win" | "linux" | "generic";
  size?: number;        // px; default 16
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone"; // for Phosphor
  className?: string;
  "aria-label"?: string;
}

export function Icon({ name, platform = "auto", size = 16, weight = "regular", className, ...rest }: IconProps) {
  const target = platform === "auto" ? getPlatform() : platform;
  const entry = resolve(name, target, weight);
  if (entry.kind === "font") {
    return (
      <span
        aria-hidden={!rest["aria-label"]}
        role={rest["aria-label"] ? "img" : undefined}
        className={`nui-icon nui-icon-font ${className ?? ""}`}
        style={{ fontFamily: entry.family, fontSize: size, lineHeight: 1 }}
        {...rest}
      >
        {entry.char}
      </span>
    );
  }
  return (
    <svg
      aria-hidden={!rest["aria-label"]}
      role={rest["aria-label"] ? "img" : undefined}
      className={`nui-icon ${className ?? ""}`}
      width={size} height={size}
      viewBox="0 0 24 24"
      {...rest}
    >
      <use href={`#nui-icon-${entry.id}`} />
    </svg>
  );
}
```

Accessibility:
- No `aria-label` → icon is decorative (`aria-hidden={true}`).
- `aria-label` set → `role="img"`.

## Tray icons

Tray icons need bitmap-able sources because `tauri::tray::TrayIconBuilder::with_icon` takes RGBA bytes. The plugin includes a small per-name PNG bitmap set (16×16 + 32×32 for HiDPI) for ~10 common tray names: `app`, `notification`, `notification-active`, `record`, `record-active`, `pause`, `play`, `cog`. Anything else is consumer-supplied via `iconRgba`.

Tray icons on macOS should be **template images** — single-color SVG converted to PNG with alpha mask. The reconciler sets `template: true` on macOS automatically.

## Menu icons

`IconMenuItem` accepts:

- macOS: `IconMenuItem::NativeIcon` (per [03-platform-macos.md § NativeIcon](./03-platform-macos.md#nativeicon-predefined-item)) — preferred for system-shaped icons.
- Cross-platform: PNG bitmap from a registered name. The reconciler renders the registered SVG to a 16×16 PNG (canvas-based on consumer side, or pre-baked at build time — we pre-bake to avoid runtime canvas work).

## Bundle size discipline

The icons package is the largest in the workspace if we're not careful. Discipline:

- Lucide + Fluent + Phosphor are *peer deps*, not direct deps. Consumers `pnpm add lucide-react @phosphor-icons/react @fluentui/svg-icons` themselves.
- The plugin imports from these peer deps using **per-icon paths** (`lucide-react/icons/search`) so tree-shaking works.
- The hand-curated registry maps logical names to import specifiers; the build step generates a tree-shakable barrel.

Target bundle for `<Icon>` alone (without registry): <2KB gzipped. With the chrome sprite preloaded: +3KB.

## Runtime detection helpers

```ts
// packages/icons/src/detect.ts
export function hasSegoeFluentIcons(): boolean {
  return document.fonts.check('1em "Segoe Fluent Icons"');
}
export function hasSfPro(): boolean {
  return document.fonts.check('1em "SF Pro Text"');
}
```

Called at `bootstrap()` time; results cached on `window` (`window.__nuiIconCapabilities`). Consumers can subscribe via `iconCapabilitiesChanged` event if they install fonts at runtime — but realistically this is set once and never changes.

## Per-subtree platform override (dev tool)

Per saved guidance "Two chrome modes, no skin tool": there is **no runtime platform override** in the public API. The single exception is the docs Icons page which renders side-by-side comparisons:

```tsx
{/* Only on the Icons docs page — not in the React adapter's public API. */}
<div data-platform-override="mac">
  <Icon name="search" platform="auto" />
</div>
<div data-platform-override="win">
  <Icon name="search" platform="auto" />
</div>
```

The Icons component reads `closest('[data-platform-override]')?.dataset.platformOverride` ahead of `getPlatform()`. This subtree-only override is **only respected by `<Icon>`** — it does not propagate to chrome decisions, theme tokens, or any other component. The override exists exclusively for visual review on the docs site.

## Open questions

- Whether to ship a "Lucide subset" with only the ~120 used names baked into the package (tree-shaking-by-default) vs the peer-dep route. Peer dep is simpler; reconsider if bundle becomes a complaint.
- Whether the registry should be JSON (build-time) or TS (compile-time). TS for now — type-checking icon-name typos is too valuable.
- How to expose icon weight on chrome icons (e.g., minimize vs minimize-fill). Consumers can pass `weight` through the chrome components if they want; default is `regular`.
