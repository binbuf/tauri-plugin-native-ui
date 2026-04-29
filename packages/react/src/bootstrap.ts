// SPDX-License-Identifier: MIT OR Apache-2.0

import {
  platformInfo,
  themeGet,
  themeSubscribe,
  type AccentColor,
  type OperatingSystem,
  type PlatformInfo,
} from "@native-ui/tauri";
import type { ChromeMode } from "./platform/ChromeMode";
import {
  getChromeModeState,
  getPlatformInfoState,
  getPlatformState,
  getReadyState,
  setChromeMode,
  setPlatform,
  setPlatformInfo,
  setReady,
} from "./platform/platform";

export type { ChromeMode } from "./platform/ChromeMode";

export interface BootstrapOptions {
  /** Which chrome pipeline this app uses. Default: 'native'. */
  chrome?: ChromeMode;
  /**
   * If true, asserts that tauri.conf.json is correctly configured for the
   * chrome mode. Default: true.
   */
  assertConfig?: boolean;
}

/**
 * Initialise the React adapter. Call once from `main.tsx` and `await` before
 * the first `createRoot`/`hydrateRoot`. After it resolves, hooks like
 * `useTheme()` will return live values and `<html>` carries the
 * `data-platform`, `data-chrome-mode`, and `data-color-scheme` attributes the
 * tokens package keys off.
 */
export async function bootstrap(opts: BootstrapOptions = {}): Promise<void> {
  const chromeMode: ChromeMode = opts.chrome ?? "native";
  setChromeMode(chromeMode);

  const info = await platformInfo();
  setPlatform(info.os);
  setPlatformInfo(info);

  const root = document.documentElement;
  root.dataset.platform = info.os;
  root.dataset.chromeMode = chromeMode;
  if (info.de) root.dataset.de = info.de;

  const assertConfig = opts.assertConfig ?? true;

  if (chromeMode === "custom" && info.hasNativeDecorations && assertConfig) {
    throw new Error(
      "[native-ui] chrome: 'custom' requires `decorations: false` in tauri.conf.json " +
        "for the active window. See docs/design/06-chrome-modes.md.",
    );
  }
  if (chromeMode === "native" && !info.hasNativeDecorations) {
    console.warn(
      "[native-ui] chrome: 'native' but decorations: false in tauri.conf.json — " +
        "no titlebar will render unless you also use `chrome: 'custom'`.",
    );
  }

  // Snapshot theme + initial dataset (Rust may have already injected it
  // pre-paint via initialization_script; this is the React-side
  // reconciliation).
  const snap = await themeGet();
  root.dataset.colorScheme = snap.scheme;
  root.dataset.contrast = snap.contrast;
  root.dataset.reducedMotion = String(snap.reducedMotion);
  applyAccent(snap.accent);

  // Make sure the Rust side is emitting change events.
  await themeSubscribe();

  setReady(true);
}

/** OS the app is currently running on. Stable for the lifetime of the process. */
export const getPlatform = (): OperatingSystem => getPlatformState();

/** Chrome mode the app booted into. Stable for the lifetime of the process. */
export const getChromeMode = (): ChromeMode => getChromeModeState();

/** Whether `bootstrap()` has resolved. */
export const isReady = (): boolean => getReadyState();

/**
 * Full `PlatformInfo` snapshot captured during `bootstrap()`. Returns `null`
 * if `bootstrap()` has not run (e.g. unit tests). Stable for the process
 * lifetime once populated.
 */
export const getPlatformInfo = (): PlatformInfo | null => getPlatformInfoState();

/**
 * Push the accent color into the CSS custom properties that the tokens
 * package consumes. Exposed for tests and for hooks that re-apply on change.
 */
export function applyAccent(accent: AccentColor): void {
  const [r, g, b, a] = accent.rgba;
  const root = document.documentElement;
  root.style.setProperty("--nui-accent-r", String(r));
  root.style.setProperty("--nui-accent-g", String(g));
  root.style.setProperty("--nui-accent-b", String(b));
  root.style.setProperty("--nui-accent-a", String(a / 255));
}
