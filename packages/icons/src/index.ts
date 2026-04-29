// SPDX-License-Identifier: MIT OR Apache-2.0

// Public surface of `@native-ui/icons`. The React `<Icon>` component is
// intentionally exported only from `@native-ui/icons/react` so non-React
// consumers (e.g. a future Solid adapter, or a Rust-side bundler that wants
// the registry without React) can pull just the resolver.

export { resolve, spriteIdOf, type ResolvedIcon, type ResolveOptions } from "./resolve";
export {
  registry,
  iconNames,
  iconCount,
  type IconEntry,
  type IconFontSource,
} from "./registry";
export {
  hasSfPro,
  hasSegoeFluentIcons,
  resetFontCapabilityCache,
} from "./detect";
export { detectIconPlatform, type IconPlatform } from "./platform";

/**
 * Names that render off the bundled chrome sprite — the subset of icons
 * `bootstrap()` injects pre-React. Useful for the `<MenuBar>` reconciler
 * which wants to know which icon names it can rely on without extra
 * bundling.
 */
export const CHROME_SPRITE_NAMES = [
  "min",
  "max",
  "restore",
  "close",
  "chevron-down",
  "chevron-up",
  "chevron-left",
  "chevron-right",
  "ellipsis-vertical",
  "ellipsis-horizontal",
] as const;

/**
 * Names baked as PNG bitmaps for the Rust tray reconciler. Mirrors the set
 * iterated by `scripts/bake-tray.ts`. Surfaced so consumers can validate
 * `TraySchema.iconName` against it before sending IPC.
 */
export const TRAY_BITMAP_NAMES = [
  "app",
  "notification-active",
  "notification-idle",
  "record-active",
  "play",
  "pause",
  "stop",
  "record",
  "bell",
  "cog",
] as const;

export type ChromeSpriteName = (typeof CHROME_SPRITE_NAMES)[number];
export type TrayBitmapName = (typeof TRAY_BITMAP_NAMES)[number];
