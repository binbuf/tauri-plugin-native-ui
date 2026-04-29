// SPDX-License-Identifier: MIT OR Apache-2.0

// Internal module-level state populated by `bootstrap()`. The platform
// and chrome mode are set once and never change at runtime — see
// docs/design/06-chrome-modes.md#contract.
import type { OperatingSystem, PlatformInfo } from "@native-ui/tauri";
import type { ChromeMode } from "./ChromeMode";

let _platform: OperatingSystem = "macos";
let _chromeMode: ChromeMode = "native";
let _ready = false;
let _platformInfo: PlatformInfo | null = null;

export function setPlatform(os: OperatingSystem): void {
  _platform = os;
}

export function setChromeMode(mode: ChromeMode): void {
  _chromeMode = mode;
}

export function setReady(ready: boolean): void {
  _ready = ready;
}

export function setPlatformInfo(info: PlatformInfo | null): void {
  _platformInfo = info;
}

export function getPlatformState(): OperatingSystem {
  return _platform;
}

export function getChromeModeState(): ChromeMode {
  return _chromeMode;
}

export function getReadyState(): boolean {
  return _ready;
}

export function getPlatformInfoState(): PlatformInfo | null {
  return _platformInfo;
}
