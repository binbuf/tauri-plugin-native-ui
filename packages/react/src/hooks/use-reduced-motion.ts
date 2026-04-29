// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect, useState } from "react";
import { onReducedMotionChanged, themeGet } from "@native-ui/tauri";

/**
 * Returns the current "reduce motion" preference. Subscribes to
 * `native-ui://reduced-motion-changed`.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    const ds =
      typeof document !== "undefined"
        ? document.documentElement.dataset.reducedMotion
        : undefined;
    return ds === "true";
  });

  useEffect(() => {
    let alive = true;
    themeGet().then((snap) => {
      if (!alive) return;
      setReduced(snap.reducedMotion);
      document.documentElement.dataset.reducedMotion = String(snap.reducedMotion);
    });
    const unlistenP = onReducedMotionChanged((e) => {
      if (!alive) return;
      setReduced(e.payload.value);
      document.documentElement.dataset.reducedMotion = String(e.payload.value);
    });
    return () => {
      alive = false;
      unlistenP.then((fn) => fn());
    };
  }, []);

  return reduced;
}
