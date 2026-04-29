// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect, useState } from "react";
import { onAccentChanged, themeGet, type AccentColor } from "@native-ui/tauri";
import { applyAccent } from "../bootstrap";

/**
 * Returns the current accent color. Subscribes to
 * `native-ui://accent-changed` and re-applies the `--nui-accent-{r,g,b,a}`
 * CSS custom properties on every change.
 */
export function useAccent(): AccentColor {
  const [accent, setAccent] = useState<AccentColor>(() => ({
    rgba: [0, 122, 255, 255],
    name: null,
  }));

  useEffect(() => {
    let alive = true;
    themeGet().then((snap) => {
      if (!alive) return;
      setAccent(snap.accent);
      applyAccent(snap.accent);
    });
    const unlistenP = onAccentChanged((e) => {
      if (!alive) return;
      setAccent(e.payload.accent);
      applyAccent(e.payload.accent);
    });
    return () => {
      alive = false;
      unlistenP.then((fn) => fn());
    };
  }, []);

  return accent;
}
