// SPDX-License-Identifier: MIT OR Apache-2.0

import { invoke } from "@tauri-apps/api/core";
import { mapError } from "./errors";
import type { PlatformInfo } from "./types";

export const PLATFORM_INFO_COMMAND = "plugin:native-ui|platform_info";

export async function platformInfo(): Promise<PlatformInfo> {
  try {
    return await invoke<PlatformInfo>(PLATFORM_INFO_COMMAND);
  } catch (e: unknown) {
    throw mapError(e);
  }
}
