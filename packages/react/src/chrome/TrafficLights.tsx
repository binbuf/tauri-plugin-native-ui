// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { chromeApplyTitleBar, type TrafficLightInset } from "@native-ui/tauri";
import { getChromeMode, getPlatform } from "../bootstrap";

export type { TrafficLightInset };

export interface TrafficLightsProps {
  /**
   * `"native"` (default) lets the real AppKit buttons sit on top, positioned
   * by the plugin's `chromeApplyTitleBar` call — this is the Apple HIG path.
   * `"html"` paints three CSS circles. Accessibility-discouraged; available
   * for headless screenshot scenarios.
   */
  variant?: "native" | "html";
  /** Inset for the AppKit buttons. Defaults to `{ x: 12, y: 7 }`. */
  inset?: TrafficLightInset;
}

const DEFAULT_INSET: TrafficLightInset = { x: 12, y: 7 };

export function TrafficLights({
  variant = "native",
  inset = DEFAULT_INSET,
}: TrafficLightsProps) {
  if (getChromeMode() !== "custom") return null;
  if (getPlatform() !== "macos") return null;

  useEffect(() => {
    chromeApplyTitleBar({
      style: "overlay",
      inset,
      transparent: true,
    }).catch((err) => console.error("[native-ui] chromeApplyTitleBar failed", err));
  }, [inset.x, inset.y]);

  if (variant === "html") {
    const close = () => void getCurrentWebviewWindow().close();
    const minimize = () => void getCurrentWebviewWindow().minimize();
    const zoom = () => void getCurrentWebviewWindow().toggleMaximize();
    return (
      <div
        className="nui-traffic-lights nui-traffic-lights--html"
        aria-label="Traffic light controls"
      >
        <button
          type="button"
          aria-label="Close"
          className="nui-traffic-light nui-traffic-light--close"
          onClick={close}
        />
        <button
          type="button"
          aria-label="Minimize"
          className="nui-traffic-light nui-traffic-light--min"
          onClick={minimize}
        />
        <button
          type="button"
          aria-label="Zoom"
          className="nui-traffic-light nui-traffic-light--zoom"
          onClick={zoom}
        />
      </div>
    );
  }

  // 'native': empty placeholder — the real AppKit buttons paint on top.
  return (
    <div
      className="nui-traffic-lights nui-traffic-lights--native"
      aria-hidden="true"
      style={{ width: 68, height: 16, marginLeft: inset.x, marginTop: inset.y, alignSelf: 'flex-start' }}
    />
  );
}
