// SPDX-License-Identifier: MIT OR Apache-2.0

import { type ReactNode } from "react";
import {
  useCaptionHover,
  type CaptionKind,
} from "./use-caption-hover";

export interface CaptionButtonProps {
  kind: CaptionKind;
  onClick: () => void;
}

const LABELS: Record<CaptionKind, string> = {
  min: "Minimize",
  max: "Maximize",
  close: "Close",
};

export function CaptionButton({ kind, onClick }: CaptionButtonProps) {
  const { state, bind } = useCaptionHover(kind);
  return (
    <button
      type="button"
      aria-label={LABELS[kind]}
      className={`nui-caption-button nui-caption-button--${kind}`}
      data-state={state}
      data-nui-window-control={kind}
      onClick={onClick}
      {...bind}
    >
      <CaptionIcon kind={kind} />
    </button>
  );
}

function CaptionIcon({ kind }: { kind: CaptionKind }): ReactNode {
  // Inline 10x10 SVG glyphs matching the Win 11 caption metrics. Stroke uses
  // currentColor so the close-button hover state can flip the foreground to
  // white via CSS without re-rendering.
  switch (kind) {
    case "min":
      return (
        <svg aria-hidden="true" viewBox="0 0 10 10" width="10" height="10">
          <line x1="0" y1="5" x2="10" y2="5" stroke="currentColor" strokeWidth="1" />
        </svg>
      );
    case "max":
      return (
        <svg aria-hidden="true" viewBox="0 0 10 10" width="10" height="10">
          <rect
            x="0.5"
            y="0.5"
            width="9"
            height="9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          />
        </svg>
      );
    case "close":
      return (
        <svg aria-hidden="true" viewBox="0 0 10 10" width="10" height="10">
          <line x1="0" y1="0" x2="10" y2="10" stroke="currentColor" strokeWidth="1" />
          <line x1="10" y1="0" x2="0" y2="10" stroke="currentColor" strokeWidth="1" />
        </svg>
      );
  }
}
