// SPDX-License-Identifier: MIT OR Apache-2.0

import { getChromeMode } from "../bootstrap";

export interface DragRegionProps {
  className?: string;
}

// `data-tauri-drag-region` is the contract the WebView2/WebKit shim watches for
// hit-testing. The absolute-positioned div under the titlebar keeps the entire
// header draggable while the slot children sit on top in `no-drag`. See
// docs/design/04-platform-windows.md trap #5 (Issue #9901) for why we don't
// rely on `-webkit-app-region` alone on Windows.
export function DragRegion({ className }: DragRegionProps) {
  if (getChromeMode() !== "custom") return null;
  return (
    <div
      data-tauri-drag-region
      className={`nui-drag-region${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    />
  );
}
