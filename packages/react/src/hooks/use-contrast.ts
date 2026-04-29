// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect, useState } from "react";
import { onContrastChanged, themeGet, type Contrast } from "@native-ui/tauri";

/**
 * Returns the current contrast preference (`standard` or `increased`).
 * Subscribes to `native-ui://contrast-changed`.
 */
export function useContrast(): Contrast {
  const [contrast, setContrast] = useState<Contrast>(() => {
    const ds =
      typeof document !== "undefined"
        ? (document.documentElement.dataset.contrast as Contrast | undefined)
        : undefined;
    return ds ?? "standard";
  });

  useEffect(() => {
    let alive = true;
    themeGet().then((snap) => {
      if (!alive) return;
      setContrast(snap.contrast);
      document.documentElement.dataset.contrast = snap.contrast;
    });
    const unlistenP = onContrastChanged((e) => {
      if (!alive) return;
      setContrast(e.payload.value);
      document.documentElement.dataset.contrast = e.payload.value;
    });
    return () => {
      alive = false;
      unlistenP.then((fn) => fn());
    };
  }, []);

  return contrast;
}
