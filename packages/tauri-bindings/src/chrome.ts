// SPDX-License-Identifier: MIT OR Apache-2.0

import { invoke } from "@tauri-apps/api/core";
import { mapError } from "./errors";
import type {
  BackdropApplied,
  BackdropOptions,
  CaptionButtonRectsPayload,
  TitleBarApplied,
  TitleBarOptions,
} from "./types";

export const CHROME_APPLY_TITLEBAR_COMMAND = "plugin:native-ui|chrome_apply_titlebar";
export const CHROME_APPLY_BACKDROP_COMMAND = "plugin:native-ui|chrome_apply_backdrop";
export const CHROME_SET_CAPTION_BUTTON_RECTS_COMMAND =
  "plugin:native-ui|chrome_set_caption_button_rects";

/// Apply a title-bar configuration to the named (or default `"main"`) window.
///
/// Mirrors `chrome_apply_titlebar` in `crates/tauri-plugin-native-ui/src/commands.rs`.
/// On macOS this is the real path; on Windows / Linux it is currently a
/// faithful no-op echo (real Windows path lands in task 10).
export async function chromeApplyTitleBar(
  opts: TitleBarOptions,
): Promise<TitleBarApplied> {
  try {
    return await invoke<TitleBarApplied>(CHROME_APPLY_TITLEBAR_COMMAND, { opts });
  } catch (e: unknown) {
    throw mapError(e);
  }
}

/// Apply a backdrop (vibrancy / Mica / Acrylic / Tabbed / Liquid-Glass) to
/// the named (or default `"main"`) window.
///
/// Mirrors `chrome_apply_backdrop` in `crates/tauri-plugin-native-ui/src/commands.rs`.
/// The Rust side returns `applied: 'css-fallback'` when the OS / build /
/// safe-mode combo can't paint the backdrop natively; the React adapter
/// (in `@native-ui/react`) sets `nui-backdrop-{type}` on `<html>` so the
/// `@native-ui/tokens` `backdrop-fallback.css` rule paints the approximation.
/// This wrapper itself does *not* mutate the DOM — keep the binding layer
/// pure so non-React consumers can use it directly. See
/// `docs/design/06-chrome-modes.md#what-chromeapplybackdrop-does-in-each-mode`.
export async function chromeApplyBackdrop(
  opts: BackdropOptions,
): Promise<BackdropApplied> {
  try {
    return await invoke<BackdropApplied>(CHROME_APPLY_BACKDROP_COMMAND, { opts });
  } catch (e: unknown) {
    throw mapError(e);
  }
}

/**
 * Report the consumer-rendered caption-button rects (in physical pixels)
 * to the Rust plugin so the Win 11 Snap-Layouts HWND subclass can answer
 * `WM_NCHITTEST` correctly. Hovering the maximize button rect makes the OS
 * spawn the Snap-Layouts flyout.
 *
 * Call on every layout change, window resize, and DPI change. Multiply CSS
 * coordinates by `window.devicePixelRatio` before sending — Win32 hit-tests
 * in physical pixels. Mirrors `chrome_set_caption_button_rects` in
 * `crates/tauri-plugin-native-ui/src/commands.rs`.
 *
 * No-op success on macOS / Linux — caption buttons there are either
 * system-drawn or absent. Errors with `Platform("subclass not installed
 * …")` on Windows when called before `chromeApplyTitleBar({ style:
 * "overlay" | "transparent" })`.
 */
export async function chromeSetCaptionButtonRects(
  payload: CaptionButtonRectsPayload,
): Promise<void> {
  try {
    return await invoke<void>(CHROME_SET_CAPTION_BUTTON_RECTS_COMMAND, { payload });
  } catch (e: unknown) {
    throw mapError(e);
  }
}
