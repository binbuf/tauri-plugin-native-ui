---
status: completed
phase: js-bindings
depends-on: ["06"]
implements:
  - ../design/02-rust-plugin.md
  - ../design/01-architecture.md
---

# 07 — `@native-ui/tauri` bindings package

## Goal

Build the framework-agnostic JS package that wraps every Rust command in a typed `invoke()` call and provides typed event-subscription helpers. After this task, any TS app (React, Svelte, vanilla, etc.) can call `platformInfo()`, `themeGet()`, `subscribeThemeChanges()` etc. without touching `@tauri-apps/api` directly.

## Steps

1. **Package structure**
   ```
   packages/tauri-bindings/
   ├── src/
   │   ├── index.ts        # public re-exports
   │   ├── platform.ts     # platformInfo()
   │   ├── theme.ts        # themeGet(), subscribeThemeChanges() etc.
   │   ├── chrome.ts       # chromeApplyTitleBar() etc. — populated in tasks 09–14
   │   ├── menu.ts         # menuApplyDeclarative() — task 15
   │   ├── tray.ts         # trayApplyDeclarative() — task 17
   │   ├── events.ts       # event topic constants + typed listen helpers
   │   ├── errors.ts       # PrivateApiRequiredError, etc.
   │   └── types.ts        # all shared types
   ├── vite.config.ts      # library mode (per task 01)
   ├── tsconfig.json
   └── package.json
   ```

2. **Type definitions**
   `src/types.ts` mirrors `models.rs` exactly. Examples:
   ```ts
   export type OperatingSystem = "macos" | "windows" | "linux";
   export type DesktopEnvironment =
     | "gnome" | "pantheon" | "cinnamon" | "budgie"
     | "mate" | "xfce" | "kde-plasma"
     | "hyprland" | "sway" | "other";

   export interface PlatformInfo {
     os: OperatingSystem;
     version: string;
     de: DesktopEnvironment | null;
     isAppStoreBuild: boolean;
     supportsMica: boolean;
     supportsAcrylic: boolean;
     supportsLiquidGlass: boolean;
     supportsVibrancy: boolean;
     hasNativeDecorations: boolean;
   }

   export type ColorScheme = "light" | "dark";
   export type Contrast = "standard" | "increased";

   export interface AccentColor {
     rgba: [number, number, number, number];
     name?: string | null;
   }

   export interface ThemeSnapshot {
     scheme: ColorScheme;
     accent: AccentColor;
     contrast: Contrast;
     reducedMotion: boolean;
   }
   ```

3. **`invoke()` wrappers**
   `src/platform.ts`:
   ```ts
   import { invoke } from "@tauri-apps/api/core";
   import type { PlatformInfo } from "./types";

   export function platformInfo(): Promise<PlatformInfo> {
     return invoke<PlatformInfo>("plugin:native-ui|platform_info");
   }
   ```

   `src/theme.ts`:
   ```ts
   import { invoke } from "@tauri-apps/api/core";
   import type { ThemeSnapshot } from "./types";

   export function themeGet(): Promise<ThemeSnapshot> {
     return invoke<ThemeSnapshot>("plugin:native-ui|theme_get");
   }

   export function themeSubscribe(): Promise<void> {
     return invoke<void>("plugin:native-ui|theme_subscribe");
   }
   ```

   Tauri 2's command convention is `plugin:<name>|<command>`. The plugin name is `native-ui` (from `Builder::new("native-ui")`).

4. **Event constants and typed helpers**
   `src/events.ts`:
   ```ts
   import { listen, type UnlistenFn, type Event } from "@tauri-apps/api/event";
   import type { ColorScheme, AccentColor, Contrast } from "./types";

   export const EVENTS = {
     themeChanged:        "native-ui://theme-changed",
     accentChanged:       "native-ui://accent-changed",
     contrastChanged:     "native-ui://contrast-changed",
     reducedMotionChanged: "native-ui://reduced-motion-changed",
     chromeChanged:       "native-ui://chrome-changed",
     captionHover:        "native-ui://caption-hover",
     menuAction:          "native-ui://menu-action",
     trayAction:          "native-ui://tray-action",
   } as const;

   export interface ThemeChangedPayload   { scheme: ColorScheme }
   export interface AccentChangedPayload  { accent: AccentColor }
   export interface ContrastChangedPayload { value: Contrast }
   export interface ReducedMotionChangedPayload { value: boolean }

   export function onThemeChanged(handler: (e: Event<ThemeChangedPayload>) => void): Promise<UnlistenFn> {
     return listen(EVENTS.themeChanged, handler);
   }
   export function onAccentChanged(handler: (e: Event<AccentChangedPayload>) => void): Promise<UnlistenFn> {
     return listen(EVENTS.accentChanged, handler);
   }
   // ... and so on for each event
   ```

5. **Error types**
   `src/errors.ts`:
   ```ts
   export class NativeUiError extends Error {
     constructor(message: string, public cause?: unknown) {
       super(message);
       this.name = "NativeUiError";
     }
   }

   export class PrivateApiRequiredError extends NativeUiError {
     constructor() {
       super("private API required but disabled — see https://...");
       this.name = "PrivateApiRequiredError";
     }
   }
   ```

   The `invoke()` wrappers `try { ... } catch (e: unknown) { throw mapError(e); }` and map known string-error-prefixes to typed errors. Generic Rust errors fall through as `NativeUiError`.

6. **Public exports**
   `src/index.ts`:
   ```ts
   export * from "./types";
   export * from "./errors";
   export * from "./events";
   export * from "./platform";
   export * from "./theme";
   // Other modules added in subsequent tasks.
   ```

7. **Package.json**
   ```jsonc
   {
     "name": "@native-ui/tauri",
     "version": "0.0.0",
     "type": "module",
     "exports": { ".": { "import": "./dist/index.js", "types": "./dist/index.d.ts" } },
     "files": ["dist"],
     "peerDependencies": { "@tauri-apps/api": "^2" },
     "devDependencies": { "@tauri-apps/api": "^2" },
     "scripts": { "build": "vite build", "typecheck": "tsc --noEmit" }
   }
   ```

8. **Vitest tests**
   - Unit tests with `@tauri-apps/api/core` mocked (`vi.mock`) so we can assert that `platformInfo()` calls `invoke` with the right command name.
   - Type tests via `// @ts-expect-error` lines that verify `invoke<PlatformInfo>` returns the right shape.

## Acceptance criteria

- [ ] `pnpm --filter @native-ui/tauri build` produces `dist/index.js` and `dist/index.d.ts`.
- [ ] `pnpm --filter @native-ui/tauri typecheck` passes.
- [ ] `pnpm --filter @native-ui/tauri test` passes (mocked `invoke` calls).
- [ ] Each Rust command from tasks 04, 05, 06 has a corresponding TS function: `platformInfo`, `themeGet`, `themeSubscribe`.
- [ ] Each event topic from [02-rust-plugin.md § Events](../design/02-rust-plugin.md#events) has a typed `onX(handler)` helper in `events.ts`.
- [ ] Type definitions match `models.rs` field-for-field. (Hand-maintained; see [Risk 14](../design/14-risks.md#risk-14--ipc-schema-drift-between-rust-and-ts).)
- [ ] `peerDependencies` declares `@tauri-apps/api ^2` (not `dependencies` — keeps consumer flexible).
- [ ] No imports from `@native-ui/react` (this package is framework-agnostic).

## Out of scope

- React hooks — [task 08](./08-react-adapter-foundations.md).
- Chrome / menu / tray bindings — [tasks 09, 11, 14, 15, 17](./09-titlebar-macos.md).
- Type generation from Rust (`ts-rs`, `specta`) — see [Risk 14](../design/14-risks.md#risk-14--ipc-schema-drift-between-rust-and-ts).

## Notes

- Tauri 2's command name format is `plugin:<plugin-name>|<command>`. Get this wrong and the IPC silently fails. Tests should assert exact command-name strings.
- `@tauri-apps/api ^2` is a peer dep, not a regular dep — consumers control the version.
