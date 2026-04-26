---
status: completed
phase: foundation
depends-on: ["01"]
implements:
  - ../design/08-theming.md
---

# 02 — Tokens package

## Goal

Build the `@native-ui/tokens` package: W3C DTCG JSON inputs, Style Dictionary 4 build, CSS variable output for base + light + dark + per-platform overrides + reduced-motion, and a typed JS export.

After this task, consumers can `import "@native-ui/tokens/css"` and `import { tokens } from "@native-ui/tokens"`. The kitchen-sink (task 19) will pick this up.

## Steps

1. **Source token files** under `packages/tokens/tokens/`:
   - `color/base.json` — neutrals, alpha scale (e.g., `gray.100` through `gray.900`, `alpha.5` through `alpha.95`).
   - `color/light.json` — light scheme: `bg`, `fg`, `muted`, `border`, `hairline`, `card-bg`, `headerbar-bg`, `sidebar-bg`.
   - `color/dark.json` — dark scheme equivalents.
   - `color/accent.json` — accent palette including `--nui-accent-r/g/b/a` defaults per platform (macOS `controlAccentColor` blue, Win `AccentColor` blue, Adwaita 9-name palette).
   - `typography/families.json` — `font-sans`, `font-mono` (platform-overridden).
   - `typography/scale.json` — `text-xs/sm/md/lg/xl`, `line-height-tight/normal/loose`.
   - `typography/weight.json` — 300/400/500/600/700.
   - `space.json` — 4px-grid `space-1` through `space-12`.
   - `radius.json` — `radius-sm/md/lg/xl`, `window-radius` (platform-overridden).
   - `shadow.json` — `elevation-sm/md/lg`, NOT used in `forced-colors: active`.
   - `motion/duration.json` — `duration-50/100/150/200/250/300/400/500ms`.
   - `motion/easing.json` — `ease-decelerate`, `ease-accelerate`, `ease-standard`, `ease-spring`.
   - `platform/macos.json` — overrides: window-radius 10px, font stacks, etc.
   - `platform/windows.json` — overrides: window-radius 8px, font stacks.
   - `platform/linux-adwaita.json` — overrides: window-radius 12px, Adwaita palette, dim opacity, font stacks.

2. **Style Dictionary build config**
   `packages/tokens/build.config.ts`:
   ```ts
   import StyleDictionary from "style-dictionary";

   const sd = StyleDictionary.extend({
     source: ["tokens/**/*.json"],
     platforms: {
       css: {
         transformGroup: "css",
         buildPath: "dist/css/",
         files: [
           { destination: "tokens.css", format: "css/variables", filter: t => !t.path[0]?.startsWith("platform-") },
           { destination: "platform-macos.css",        format: "css/variables", filter: t => t.path[0] === "platform-macos" },
           { destination: "platform-windows.css",      format: "css/variables", filter: t => t.path[0] === "platform-windows" },
           { destination: "platform-linux-adwaita.css", format: "css/variables", filter: t => t.path[0] === "platform-linux-adwaita" },
         ],
         options: { selector: ":root" },
       },
       js: {
         transformGroup: "js",
         buildPath: "dist/js/",
         files: [{ destination: "tokens.js", format: "javascript/es6" }],
       },
     },
   });

   sd.buildAllPlatforms();
   ```

   Platform-specific selectors are wrapped in custom formats so the platform CSS files emit:
   ```css
   :root[data-platform="macos"] { /* tokens... */ }
   ```
   not just `:root { ... }`. Write a custom `format: "css/variables-platform"` in `packages/tokens/formats/css-platform.ts` to handle this.

3. **Color-scheme overrides** in dedicated CSS:
   `packages/tokens/dist/css/scheme.css` (built via SD with another platform target):
   ```css
   :root[data-color-scheme="light"] { --nui-color-bg: #ffffff; ... }
   :root[data-color-scheme="dark"]  { --nui-color-bg: #1c1c1e; ... }
   ```

4. **Reduced-motion override** in dedicated CSS:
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

5. **Composed entry**
   `packages/tokens/dist/css/index.css` (an `@import` aggregator written by post-build script):
   ```css
   @import "./tokens.css";
   @import "./scheme.css";
   @import "./platform-macos.css";
   @import "./platform-windows.css";
   @import "./platform-linux-adwaita.css";
   @import "./reduced-motion.css";
   ```

6. **Package exports**
   `packages/tokens/package.json`:
   ```jsonc
   {
     "name": "@native-ui/tokens",
     "version": "0.0.0",
     "exports": {
       ".":         { "import": "./dist/js/tokens.js", "types": "./dist/js/tokens.d.ts" },
       "./css":     "./dist/css/index.css",
       "./css/raw": "./dist/css/tokens.css",
       "./css/scheme": "./dist/css/scheme.css",
       "./css/platform-macos":         "./dist/css/platform-macos.css",
       "./css/platform-windows":       "./dist/css/platform-windows.css",
       "./css/platform-linux-adwaita": "./dist/css/platform-linux-adwaita.css"
     },
     "files": ["dist"],
     "scripts": {
       "build": "tsx build.config.ts",
       "typecheck": "tsc --noEmit",
       "test": "vitest --run"
     },
     "devDependencies": {
       "style-dictionary": "^4",
       "tsx": "^4"
     }
   }
   ```

7. **Type emission**
   Generate `dist/js/tokens.d.ts` with explicit string-literal token names so consumers get autocomplete:
   ```ts
   export interface Tokens {
     color: { bg: string; fg: string; /* ... */ };
     space: { 1: string; 2: string; /* ... */ };
     /* ... */
   }
   export const tokens: Tokens;
   ```
   Style Dictionary's `javascript/es6` format emits constants per-token; add a small post-build TS script that aggregates them into a `Tokens` shape and writes `tokens.d.ts`.

8. **Contrast-check**
   Add a script `packages/tokens/scripts/check-contrast.ts` that asserts every text-on-background pair meets WCAG AA (4.5:1 for normal, 3:1 for large). Runs as part of `pnpm build`. Fails build on violation.

9. **Vitest tests**
   - Snapshot test: built CSS contains expected variable names.
   - Contrast-check assertions on key pairs (`bg`/`fg`, `card-bg`/`fg`, `accent`/`fg`).

## Acceptance criteria

- [ ] `pnpm --filter @native-ui/tokens build` produces `dist/css/index.css`, per-platform CSS files, `dist/js/tokens.js`, `dist/js/tokens.d.ts`.
- [ ] `dist/css/index.css` contains `:root { --nui-color-bg: ... }`.
- [ ] Per-platform CSS files use `:root[data-platform="..."] { ... }` selectors.
- [ ] `dist/css/scheme.css` includes both `data-color-scheme="light"` and `data-color-scheme="dark"` blocks.
- [ ] `dist/css/reduced-motion.css` collapses durations to `1ms` via `@media (prefers-reduced-motion: reduce)`.
- [ ] `pnpm --filter @native-ui/tokens test` passes (CSS snapshot + contrast).
- [ ] Importing `@native-ui/tokens` in a TS consumer yields a typed `tokens` object.
- [ ] Importing `@native-ui/tokens/css` injects the full token CSS.
- [ ] No proprietary fonts in token output (no `SF Pro` glyphs, no `Segoe Fluent Icons`). Font *stacks* reference these names — the consumer's runtime resolves them.

## Out of scope

- Tailwind 4 `@theme` integration — that lives in the consumer (kitchen-sink) ([task 19](./19-kitchen-sink-example.md)). The tokens package emits raw CSS variables only.
- Per-DE Linux refinement (KDE, XFCE) — only Adwaita ships in MVP per [05-platform-linux.md](../design/05-platform-linux.md).
- OKLCH color space — see [08-theming.md § Open questions](../design/08-theming.md#open-questions).

## Notes

- Style Dictionary 4 is a hard requirement — v3 has different format APIs.
- Per [08-theming.md § Initial values](../design/08-theming.md#initial-values-avoid-runtime-token-computation), no JS recomputes tokens at boot. CSS attribute selectors are the *only* mechanism.
- Add `@native-ui/tokens` to the kitchen-sink's Tailwind 4 config in task 19; do not couple to Tailwind here.
