---
status: complete
phase: js-bindings
depends-on: ["07", "02"]
implements:
  - ../design/01-architecture.md
  - ../design/06-chrome-modes.md
  - ../design/08-theming.md
---

# 08 — `@native-ui/react` adapter foundations

## Goal

Build the React adapter's foundational surface: `bootstrap()`, the platform/chrome-mode getters, `<ThemeProvider>`, and the four signal hooks (`useTheme`, `useAccent`, `useContrast`, `useReducedMotion`). After this task, a React app can `await bootstrap({ chrome: 'native' })` and use `useTheme()` to read the live scheme.

Custom-chrome components (`<Titlebar>`, `<WindowControls>`, etc.) come in [task 13](./13-custom-chrome-components.md).

## Steps

1. **Package structure**
   ```
   packages/react/
   ├── src/
   │   ├── index.ts                    # public re-exports
   │   ├── bootstrap.ts                # bootstrap(), getPlatform(), getChromeMode()
   │   ├── platform/
   │   │   ├── platform.ts             # internal state
   │   │   └── ChromeMode.ts           # type definition
   │   ├── hooks/
   │   │   ├── use-theme.ts
   │   │   ├── use-accent.ts
   │   │   ├── use-contrast.ts
   │   │   ├── use-reduced-motion.ts
   │   │   └── use-platform.ts
   │   ├── providers/
   │   │   └── ThemeProvider.tsx
   │   └── chrome/                     # populated in task 13
   ├── vite.config.ts
   ├── tsconfig.json
   └── package.json
   ```

2. **`bootstrap()`**
   ```ts
   // src/bootstrap.ts
   import { platformInfo, themeGet, themeSubscribe, type OperatingSystem } from "@native-ui/tauri";

   export type ChromeMode = "native" | "custom";

   let _platform: OperatingSystem = "macos";
   let _chromeMode: ChromeMode = "native";
   let _ready = false;

   export interface BootstrapOptions {
     chrome?: ChromeMode;
     /** If true, asserts that tauri.conf.json is correctly configured for the chrome mode. Default: true. */
     assertConfig?: boolean;
   }

   export async function bootstrap(opts: BootstrapOptions = {}): Promise<void> {
     _chromeMode = opts.chrome ?? "native";
     const info = await platformInfo();
     _platform = info.os;
     document.documentElement.dataset.platform = info.os;
     document.documentElement.dataset.chromeMode = _chromeMode;
     if (info.de) document.documentElement.dataset.de = info.de;

     if (_chromeMode === "custom" && info.hasNativeDecorations && (opts.assertConfig ?? true)) {
       throw new Error(
         "[native-ui] chrome: 'custom' requires `decorations: false` in tauri.conf.json " +
         "for the active window. See docs/design/06-chrome-modes.md.",
       );
     }
     if (_chromeMode === "native" && !info.hasNativeDecorations) {
       console.warn(
         "[native-ui] chrome: 'native' but decorations: false in tauri.conf.json — " +
         "no titlebar will render unless you also use `chrome: 'custom'`.",
       );
     }

     // Snapshot theme + initial dataset (Rust may have already injected it pre-paint;
     // this is the React-side reconciliation).
     const snap = await themeGet();
     document.documentElement.dataset.colorScheme = snap.scheme;
     applyAccent(snap.accent);

     await themeSubscribe(); // ensure subscriptions are running
     _ready = true;
   }

   export const getPlatform = (): OperatingSystem => _platform;
   export const getChromeMode = (): ChromeMode => _chromeMode;
   export const isReady = (): boolean => _ready;

   function applyAccent(accent: { rgba: [number, number, number, number] }) {
     const [r, g, b, a] = accent.rgba;
     const root = document.documentElement;
     root.style.setProperty("--nui-accent-r", String(r));
     root.style.setProperty("--nui-accent-g", String(g));
     root.style.setProperty("--nui-accent-b", String(b));
     root.style.setProperty("--nui-accent-a", String(a / 255));
   }
   ```

3. **Hooks**
   `src/hooks/use-theme.ts`:
   ```tsx
   import { useEffect, useState } from "react";
   import { onThemeChanged, themeGet, type ColorScheme } from "@native-ui/tauri";

   export function useTheme(): ColorScheme {
     const [scheme, setScheme] = useState<ColorScheme>(() => {
       // Bootstrap injected this on <html> pre-paint; read it.
       return (document.documentElement.dataset.colorScheme as ColorScheme) ?? "light";
     });
     useEffect(() => {
       let alive = true;
       themeGet().then((snap) => alive && setScheme(snap.scheme));
       const unlistenP = onThemeChanged((e) => {
         if (!alive) return;
         setScheme(e.payload.scheme);
         document.documentElement.dataset.colorScheme = e.payload.scheme;
       });
       return () => {
         alive = false;
         unlistenP.then((fn) => fn());
       };
     }, []);
     return scheme;
   }
   ```

   Same pattern for `useAccent`, `useContrast`, `useReducedMotion`.

   `src/hooks/use-platform.ts`:
   ```tsx
   import { getPlatform, getChromeMode, type ChromeMode } from "../bootstrap";
   import type { OperatingSystem } from "@native-ui/tauri";
   export const usePlatform = (): OperatingSystem => getPlatform();
   export const useChromeMode = (): ChromeMode => getChromeMode();
   ```
   These don't subscribe — `bootstrap()` is one-shot.

4. **`<ThemeProvider>`**
   ```tsx
   // src/providers/ThemeProvider.tsx
   import { type ReactNode } from "react";
   import { useTheme } from "../hooks/use-theme";
   import { useAccent } from "../hooks/use-accent";
   import { useContrast } from "../hooks/use-contrast";
   import { useReducedMotion } from "../hooks/use-reduced-motion";

   /**
    * Subscribes to theme/accent/contrast/reduced-motion at the app root.
    * The hooks themselves are independently usable; this is convenience.
    */
   export function ThemeProvider({ children }: { children: ReactNode }) {
     useTheme();
     useAccent();
     useContrast();
     useReducedMotion();
     return <>{children}</>;
   }
   ```

5. **Public exports**
   `src/index.ts`:
   ```ts
   export { bootstrap, getPlatform, getChromeMode, isReady, type ChromeMode, type BootstrapOptions } from "./bootstrap";
   export { useTheme } from "./hooks/use-theme";
   export { useAccent } from "./hooks/use-accent";
   export { useContrast } from "./hooks/use-contrast";
   export { useReducedMotion } from "./hooks/use-reduced-motion";
   export { usePlatform, useChromeMode } from "./hooks/use-platform";
   export { ThemeProvider } from "./providers/ThemeProvider";
   ```

6. **Package.json**
   ```jsonc
   {
     "name": "@native-ui/react",
     "version": "0.0.0",
     "type": "module",
     "sideEffects": ["**/*.css"],
     "exports": { ".": { "import": "./dist/index.js", "types": "./dist/index.d.ts" } },
     "files": ["dist"],
     "peerDependencies": {
       "@tauri-apps/api": "^2",
       "react": "^18.3 || ^19",
       "react-dom": "^18.3 || ^19"
     },
     "dependencies": {
       "@native-ui/tauri": "workspace:*",
       "@native-ui/tokens": "workspace:*"
     }
   }
   ```

7. **Tests** (Vitest jsdom)
   - `bootstrap()` sets `<html data-platform>` and `data-chrome-mode`.
   - `bootstrap({ chrome: 'custom' })` throws when `hasNativeDecorations: true` (mocked `platformInfo`).
   - `useTheme()` returns initial value from dataset, then updates on event fire (mocked `onThemeChanged`).
   - `useAccent()` updates CSS custom properties.

## Acceptance criteria

- [ ] `pnpm --filter @native-ui/react build` succeeds.
- [ ] `pnpm --filter @native-ui/react typecheck` passes.
- [ ] `pnpm --filter @native-ui/react test` passes.
- [ ] After `await bootstrap()`, `<html>` has `data-platform`, `data-chrome-mode`, `data-color-scheme` set.
- [ ] After theme change event, `useTheme()` returns the new value within one effect tick.
- [ ] After accent change event, `--nui-accent-{r,g,b,a}` CSS vars update.
- [ ] `bootstrap({ chrome: 'custom' })` with `hasNativeDecorations: true` throws (test with mocked `platformInfo`).
- [ ] `bootstrap({ chrome: 'native' })` with `hasNativeDecorations: false` warns but does not throw.
- [ ] `useChromeMode()` returns the value passed to `bootstrap()`.

## Out of scope

- Custom-chrome components (`<Titlebar>`, `<WindowControls>`, etc.) — [task 13](./13-custom-chrome-components.md).
- `useMenuSchema()` and `<MenuBar>` — [task 16](./16-custom-chrome-menubar.md).

## Notes

- `bootstrap()` is async and must complete before rendering. Consumers typically call it in `main.tsx` and `await` before the first `createRoot`/`hydrateRoot` call.
- The hooks read initial values from `data-*` attributes that the Rust `initialization_script` set pre-paint. This is the [theming design's no-flash strategy](../design/08-theming.md#initial-values-avoid-runtime-token-computation).
- The hooks are independently subscribable (each calls `listen` once per mount). `<ThemeProvider>` is convenience only. We don't share a context to avoid render storms — each hook owns its state.
- `getPlatform()` and `getChromeMode()` are sync and stable — they don't change at runtime per the [two-chrome-mode contract](../design/06-chrome-modes.md#contract).
