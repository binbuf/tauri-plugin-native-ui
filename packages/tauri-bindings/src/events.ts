// SPDX-License-Identifier: MIT OR Apache-2.0

import { listen, type Event, type UnlistenFn } from "@tauri-apps/api/event";
import type { AccentColor, ColorScheme, Contrast } from "./types";

// Topic strings the Rust side emits via `app.emit(...)`. See
// docs/design/02-rust-plugin.md#events.
export const EVENTS = {
  themeChanged: "native-ui://theme-changed",
  accentChanged: "native-ui://accent-changed",
  contrastChanged: "native-ui://contrast-changed",
  reducedMotionChanged: "native-ui://reduced-motion-changed",
  chromeChanged: "native-ui://chrome-changed",
  captionHover: "native-ui://caption-hover",
  menuAction: "native-ui://menu-action",
  trayAction: "native-ui://tray-action",
} as const;

export type EventTopic = (typeof EVENTS)[keyof typeof EVENTS];

export interface ThemeChangedPayload {
  scheme: ColorScheme;
}

export interface AccentChangedPayload {
  accent: AccentColor;
}

export interface ContrastChangedPayload {
  value: Contrast;
}

export interface ReducedMotionChangedPayload {
  value: boolean;
}

// Chrome / menu / tray payload types are populated when their corresponding
// tasks land (see tasks 09–17). `ChromeChangedPayload` stays `unknown` until
// the chrome-events surface stabilizes — currently the Rust side emits
// either `TitleBarApplied` or `BackdropApplied` on the same topic.
export type ChromeChangedPayload = unknown;

/**
 * `native-ui://caption-hover` payload — Windows-only. `button` is `"none"`
 * when the cursor leaves the non-client area entirely (the JS adapter
 * should drop pressed/hover styles in that case). `label` is the Tauri
 * window the event originated from; `null` if the HWND-to-label lookup
 * failed (rare — would only happen for windows created outside the
 * standard Tauri runtime). Mirrors the JSON the HWND subclass emits in
 * `crates/tauri-plugin-native-ui/src/platform/windows_subclass.rs`.
 */
export interface CaptionHoverPayload {
  button: "min" | "max" | "close" | "none";
  hwnd: number;
  label: string | null;
}
export type MenuActionPayload = { id: string; checked?: boolean };
export type TrayActionPayload = { id: string };

export function onThemeChanged(
  handler: (event: Event<ThemeChangedPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.themeChanged, handler);
}

export function onAccentChanged(
  handler: (event: Event<AccentChangedPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.accentChanged, handler);
}

export function onContrastChanged(
  handler: (event: Event<ContrastChangedPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.contrastChanged, handler);
}

export function onReducedMotionChanged(
  handler: (event: Event<ReducedMotionChangedPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.reducedMotionChanged, handler);
}

export function onChromeChanged(
  handler: (event: Event<ChromeChangedPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.chromeChanged, handler);
}

export function onCaptionHover(
  handler: (event: Event<CaptionHoverPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.captionHover, handler);
}

export function onMenuAction(
  handler: (event: Event<MenuActionPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.menuAction, handler);
}

export function onTrayAction(
  handler: (event: Event<TrayActionPayload>) => void,
): Promise<UnlistenFn> {
  return listen(EVENTS.trayAction, handler);
}
