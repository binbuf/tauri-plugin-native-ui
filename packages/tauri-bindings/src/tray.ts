// SPDX-License-Identifier: MIT OR Apache-2.0

import { invoke } from "@tauri-apps/api/core";
import { mapError } from "./errors";
import type { MenuSchema } from "./menu";

export const TRAY_APPLY_DECLARATIVE_COMMAND =
  "plugin:native-ui|tray_apply_declarative";

/**
 * Raw RGBA bitmap for a tray icon. Mirror of `TrayIconBitmap` in
 * `crates/tauri-plugin-native-ui/src/models.rs`. `rgba.length` MUST equal
 * `width * height * 4` — the Rust reconciler returns
 * `InvalidArgumentError` otherwise.
 */
export interface TrayIconBitmap {
  /** Row-major, top-to-bottom, sRGB. */
  rgba: Uint8Array | number[];
  width: number;
  height: number;
}

/**
 * Declarative tray description. Mirror of `TraySchema` in
 * `crates/tauri-plugin-native-ui/src/models.rs`.
 *
 * On first call the reconciler builds the tray icon (id `native-ui-tray`).
 * Subsequent calls diff against the previous schema and apply minimal
 * mutations: icon, tooltip, menu.
 *
 * Best-effort fields:
 *   - `tooltip` is silently skipped on Linux (the indicator protocol does
 *     not surface tray tooltips). Treat as Win/macOS-only when designing
 *     copy that's load-bearing.
 *   - `iconName` is reserved for the icons package (task 18). Until that
 *     ships, supply `iconRgba` directly; passing only `iconName` returns
 *     `UnsupportedError`.
 */
export interface TraySchema {
  iconName?: string;
  iconRgba?: TrayIconBitmap;
  tooltip?: string;
  menu?: MenuSchema;
}

/**
 * Push a declarative tray schema to the Rust reconciler. Mirrors
 * `tray_apply_declarative` in
 * `crates/tauri-plugin-native-ui/src/commands.rs`. Tray menu actions are
 * forwarded as `native-ui://tray-action` events with a `{ id }` payload —
 * see `onTrayAction` in `./events.ts`.
 */
export async function trayApplyDeclarative(schema: TraySchema): Promise<void> {
  try {
    return await invoke<void>(TRAY_APPLY_DECLARATIVE_COMMAND, { schema });
  } catch (e: unknown) {
    throw mapError(e);
  }
}

export { onTrayAction, type TrayActionPayload } from "./events";
