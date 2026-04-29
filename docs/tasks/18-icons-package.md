---
status: complete
phase: icons
depends-on: ["02", "08"]
implements:
  - ../design/09-icons.md
---

# 18 — `@native-ui/icons` package

## Goal

Build the `@native-ui/icons` package: layered runtime icon resolution, the `<Icon>` React component, the chrome SVG sprite, and the tray-icon bitmap subset that the Rust plugin reads via `iconName`.

## Steps

1. **Package layout**
   ```
   packages/icons/
   ├── src/
   │   ├── index.ts            # public exports
   │   ├── registry.ts         # logical-name → per-platform mapping
   │   ├── resolve.ts          # resolution algorithm
   │   ├── detect.ts           # font-availability checks
   │   ├── react/
   │   │   └── Icon.tsx
   │   ├── sprite/
   │   │   ├── chrome.svg      # combined sprite (titlebar + window controls + menu)
   │   │   └── tray/           # PNG bitmaps for tray-icon names
   │   │       ├── app-16.png
   │   │       ├── app-32.png
   │   │       ├── notification-16.png
   │   │       ├── notification-32.png
   │   │       ├── play-16.png
   │   │       ├── pause-16.png
   │   │       └── ...
   │   └── styles.css
   ├── scripts/
   │   ├── build-sprite.ts     # composes chrome.svg
   │   └── bake-tray.ts        # exports SVG to PNG via sharp
   ├── vite.config.ts
   └── package.json
   ```

2. **Registry**
   `src/registry.ts` per [09-icons.md § name registry](../design/09-icons.md#name-registry):
   ```ts
   export interface IconEntry {
     mac: { font?: { family: string; char: string }; svgFallback?: string };
     win: { font?: { family: string; char: string }; svgFallback?: string };
     linux: { svg?: string; svgFallback?: string };
     generic: { svg: string };
   }

   export const registry: Record<string, IconEntry> = {
     search: {
       mac: { font: { family: "SF Pro Text", char: "" }, svgFallback: "phosphor:magnifying-glass-regular" },
       win: { font: { family: "Segoe Fluent Icons", char: "" }, svgFallback: "fluent:search_24_regular" },
       linux: { svg: "adwaita:system-search-symbolic", svgFallback: "phosphor:magnifying-glass-regular" },
       generic: { svg: "lucide:search" },
     },
     // ~120 names: chrome essentials, menu predefined, common app actions, tray defaults.
   };
   ```

   ~120 names covering:
   - Chrome: `min`, `max`, `close`, `restore`, `chevron-down`, `chevron-up`, `chevron-left`, `chevron-right`, `ellipsis-vertical`, `ellipsis-horizontal`
   - Menu predefined: `copy`, `cut`, `paste`, `select-all`, `undo`, `redo`, `quit`, `about`, `services`, `help`
   - Common actions: `search`, `home`, `settings`, `add`, `remove`, `edit`, `save`, `delete`, `share`, `download`, `upload`, `refresh`, `play`, `pause`, `stop`, `record`, `next`, `prev`, `fullscreen`, `minimize-window`, `maximize-window`, `close-window`, `bookmark`, `star`, `heart`
   - Notification: `info`, `warning`, `error`, `success`, `bell`, `bell-off`
   - Files: `file`, `folder`, `folder-open`, `image`, `video`, `music`
   - Tray defaults: `app`, `notification-active`, `notification-idle`, `record-active`

3. **Resolution algorithm**
   `src/resolve.ts`:
   ```ts
   export interface ResolvedIcon {
     kind: "font" | "svg";
     family?: string;
     char?: string;
     spriteId?: string;
     svgPath?: string; // raw SVG path data for inline render if needed
   }

   export function resolve(name: string, platform: "mac" | "win" | "linux" | "generic"): ResolvedIcon {
     const entry = registry[name];
     if (!entry) throw new Error(`[native-ui/icons] unknown icon: ${name}`);

     if (platform === "mac" && entry.mac.font && hasSfPro()) {
       return { kind: "font", family: entry.mac.font.family, char: entry.mac.font.char };
     }
     if (platform === "win" && entry.win.font && hasSegoeFluentIcons()) {
       return { kind: "font", family: entry.win.font.family, char: entry.win.font.char };
     }
     if (platform === "linux" && entry.linux.svg) {
       return { kind: "svg", spriteId: entry.linux.svg };
     }
     // Fallback: bundled platform-flavored set, then generic
     const fallback = entry[platform].svgFallback ?? entry.generic.svg;
     return { kind: "svg", spriteId: fallback };
   }
   ```

4. **Font detection**
   `src/detect.ts`:
   ```ts
   let cached: { sfPro?: boolean; segoeFluent?: boolean } = {};

   export function hasSfPro(): boolean {
     if (cached.sfPro === undefined) {
       cached.sfPro = document.fonts.check('1em "SF Pro Text"');
     }
     return cached.sfPro;
   }

   export function hasSegoeFluentIcons(): boolean {
     if (cached.segoeFluent === undefined) {
       cached.segoeFluent = document.fonts.check('1em "Segoe Fluent Icons"');
     }
     return cached.segoeFluent;
   }
   ```

5. **Chrome SVG sprite**
   `scripts/build-sprite.ts` composes a single SVG with `<symbol id="nui-icon-{name}">…</symbol>` for each chrome-essential icon (~20 names). Inject the sprite once at `bootstrap()` time:
   ```tsx
   // packages/react/src/bootstrap.ts
   import chromeSprite from "@native-ui/icons/sprite/chrome.svg?raw";
   const div = document.createElement("div");
   div.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
   div.innerHTML = chromeSprite;
   document.body.appendChild(div);
   ```

6. **`<Icon>` component**
   `src/react/Icon.tsx` per [09-icons.md § <Icon> component](../design/09-icons.md#icon-component-react-mvp):
   ```tsx
   export function Icon({ name, platform = "auto", size = 16, weight = "regular", className, ...rest }: IconProps) {
     const target = platform === "auto" ? mapPlatform(getPlatform()) : platform;
     const entry = resolve(name, target);
     // ... font-rendering branch, svg-rendering branch
   }
   ```

   Per saved guidance ([09-icons.md § per-subtree platform override](../design/09-icons.md#per-subtree-platform-override-dev-tool)), the Icons docs page may use a `data-platform-override` attribute on a wrapping `<div>` for side-by-side review. The `<Icon>` reads `closest('[data-platform-override]')?.dataset.platformOverride` ahead of `getPlatform()`. The override is **only respected by `<Icon>`** — does not propagate to chrome, theme, or any other component.

7. **Tray icon bitmap subset**
   `scripts/bake-tray.ts` runs `sharp` to convert ~10 SVGs to 16×16 + 32×32 PNGs at build time. The Rust crate's `src/icons.rs` reads these via `include_bytes!` and exposes `resolve_tray_icon(name: &str, platform: Platform) -> tauri::image::Image`.

   Add a feature flag `tray-icons` on the Rust crate; when enabled, the bitmaps are baked into the binary. Otherwise `iconName` lookup returns `Unsupported`.

8. **Package exports**
   ```jsonc
   {
     "name": "@native-ui/icons",
     "version": "0.0.0",
     "exports": {
       ".":              { "import": "./dist/index.js", "types": "./dist/index.d.ts" },
       "./react":        { "import": "./dist/react/index.js", "types": "./dist/react/index.d.ts" },
       "./sprite/chrome.svg": "./src/sprite/chrome.svg",
       "./styles.css":   "./src/styles.css"
     },
     "files": ["dist", "src/sprite"],
     "peerDependencies": {
       "react": "^18.3 || ^19",
       "lucide-react": "^0.4",
       "@phosphor-icons/react": "^2.x",
       "@fluentui/svg-icons": "^1.x"
     }
   }
   ```

   Lucide / Phosphor / Fluent are **peer deps** so consumers tree-shake at the import-specifier level.

9. **Tests**
   - `resolve("search", "mac")` returns SF Pro entry when `hasSfPro` is mocked true.
   - `resolve("search", "mac")` returns Phosphor SVG when `hasSfPro` is mocked false.
   - `resolve("close", "win")` returns Segoe Fluent Icons entry when available.
   - `resolve("unknown")` throws.
   - `<Icon>` with `aria-label` sets `role="img"`.
   - `<Icon>` without `aria-label` sets `aria-hidden="true"`.

## Acceptance criteria

- [ ] `pnpm --filter @native-ui/icons build` produces `dist/`, including `dist/index.js`, `dist/react/index.js`, and `dist/sprite/chrome.svg`.
- [ ] Registry has ≥120 entries covering chrome essentials, menu predefined, common actions, notification, files, and tray defaults.
- [ ] Resolution prefers system fonts when available, falls back to platform SVG, then to generic Lucide SVG.
- [ ] `<Icon name="search" />` renders without errors on all three platforms.
- [ ] `<Icon name="search" aria-label="Search" />` sets `role="img"`.
- [ ] `<Icon name="search" />` (no `aria-label`) sets `aria-hidden="true"`.
- [ ] No SF Symbols glyphs, no Segoe Fluent Icons glyphs, no Apple/Microsoft proprietary assets in the package.
- [ ] `THIRD_PARTY_LICENSES.md` cites Lucide ISC, Fluent UI System Icons MIT, Phosphor MIT, and the SF Symbols / Segoe EULA verbatim.
- [ ] Per-subtree `data-platform-override` works only inside `<Icon>` — verified by a unit test that confirms it does not affect `<TrafficLights>` rendering.
- [ ] Tray bitmap subset bakes ~10 names × (16/32 px) PNGs at build time.

## Out of scope

- Adwaita symbolic SVG bundling — make optional dep, document in README.
- Animated icons (e.g., spinner) — `<Spinner>` is a separate v1 component.
- Icon-prop pass-through to Phosphor's `weight` for systems where weight matters — only forward to SVG render path; system fonts ignore weight.

## Notes

- Per [Risk 7](../design/14-risks.md#risk-7--icon-licensing-accidentally-violated), the pre-commit hook scans for accidental proprietary glyphs. Add it now while the icons package is fresh.
- The chrome sprite is bundled separately because it's used pre-React (during `bootstrap()`) and via direct `<use>` references. Don't try to thread it through `<Icon>`.
- Per [09-icons.md § per-subtree platform override](../design/09-icons.md#per-subtree-platform-override-dev-tool), the override only applies to `<Icon>` — explicitly NOT to chrome, theme, or anything else. This is the saved-memory rule: "Two chrome modes, no skin tool."
