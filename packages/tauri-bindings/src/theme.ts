// SPDX-License-Identifier: MIT OR Apache-2.0

import { invoke } from "@tauri-apps/api/core";
import { mapError } from "./errors";
import type { ThemeSnapshot } from "./types";

export const THEME_GET_COMMAND = "plugin:native-ui|theme_get";
export const THEME_SUBSCRIBE_COMMAND = "plugin:native-ui|theme_subscribe";

export async function themeGet(): Promise<ThemeSnapshot> {
  try {
    return await invoke<ThemeSnapshot>(THEME_GET_COMMAND);
  } catch (e: unknown) {
    throw mapError(e);
  }
}

export async function themeSubscribe(): Promise<void> {
  try {
    await invoke<void>(THEME_SUBSCRIBE_COMMAND);
  } catch (e: unknown) {
    throw mapError(e);
  }
}
