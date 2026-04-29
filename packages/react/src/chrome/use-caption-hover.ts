// SPDX-License-Identifier: MIT OR Apache-2.0

import { useState } from "react";

export type CaptionKind = "min" | "max" | "close";
export type CaptionHoverState = "idle" | "hover" | "pressed";

export interface CaptionHoverBind {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onMouseDown: () => void;
  onMouseUp: () => void;
}

export interface UseCaptionHoverResult {
  state: CaptionHoverState;
  bind: CaptionHoverBind;
}

// DOM-event fallback. Task 14 swaps this for a subscription to
// `native-ui://caption-hover` so Win 11 Snap-Layouts hover propagates from
// non-client hit-testing back into React.
export function useCaptionHover(_kind: CaptionKind): UseCaptionHoverResult {
  const [state, setState] = useState<CaptionHoverState>("idle");
  return {
    state,
    bind: {
      onMouseEnter: () => setState("hover"),
      onMouseLeave: () => setState("idle"),
      onMouseDown: () => setState("pressed"),
      onMouseUp: () => setState("hover"),
    },
  };
}
