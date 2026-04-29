// SPDX-License-Identifier: MIT OR Apache-2.0

import type { OperatingSystem } from "@native-ui/tauri";
import { getChromeMode, getPlatform } from "../bootstrap";
import type { ChromeMode } from "../platform/ChromeMode";

/**
 * Synchronous accessor for the booted platform. Does not subscribe — the
 * value is fixed for the lifetime of the process per the
 * docs/design/06-chrome-modes.md#contract two-mode contract.
 */
export const usePlatform = (): OperatingSystem => getPlatform();

/**
 * Synchronous accessor for the chrome mode passed to `bootstrap()`. Does not
 * subscribe — the value is fixed for the lifetime of the process.
 */
export const useChromeMode = (): ChromeMode => getChromeMode();
