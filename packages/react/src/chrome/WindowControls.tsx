// SPDX-License-Identifier: MIT OR Apache-2.0

import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getChromeMode, getPlatform } from "../bootstrap";
import { CaptionButton } from "./CaptionButton";

export function WindowControls() {
  if (getChromeMode() !== "custom") return null;
  const platform = getPlatform();
  // macOS uses <TrafficLights>; KDE on Linux falls back to SSDs (v1.1).
  if (platform === "macos") return null;

  const minimize = () => {
    void getCurrentWebviewWindow().minimize();
  };
  const toggleMaximize = () => {
    void getCurrentWebviewWindow().toggleMaximize();
  };
  const close = () => {
    void getCurrentWebviewWindow().close();
  };

  return (
    <div className="nui-window-controls" data-platform={platform}>
      <CaptionButton kind="min" onClick={minimize} />
      <CaptionButton kind="max" onClick={toggleMaximize} />
      <CaptionButton kind="close" onClick={close} />
    </div>
  );
}
