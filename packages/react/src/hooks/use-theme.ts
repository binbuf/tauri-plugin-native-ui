// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect, useState } from "react";
import { onThemeChanged, themeGet, type ColorScheme } from "@native-ui/tauri";

/**
 * Returns the current color scheme. Reads the initial value from the
 * `data-color-scheme` attribute that Rust's `initialization_script` set
 * pre-paint (or that `bootstrap()` reconciled), then subscribes to live
 * changes via `native-ui://theme-changed`.
 */
export function useTheme(): ColorScheme {
  const [scheme, setScheme] = useState<ColorScheme>(() => {
    const ds =
      typeof document !== "undefined"
        ? (document.documentElement.dataset.colorScheme as ColorScheme | undefined)
        : undefined;
    return ds ?? "light";
  });

  useEffect(() => {
    let alive = true;
    themeGet().then((snap) => {
      if (!alive) return;
      setScheme(snap.scheme);
      document.documentElement.dataset.colorScheme = snap.scheme;
    });
    const unlistenP = onThemeChanged((e) => {
      if (!alive) return;
      setScheme(e.payload.scheme);
      document.documentElement.dataset.colorScheme = e.payload.scheme;
    });
    return () => {
      alive = false;
      unlistenP.then((fn) => fn());
    };
  }, []);

  return scheme;
}
