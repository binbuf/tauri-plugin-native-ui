// SPDX-License-Identifier: MIT OR Apache-2.0

import { type ReactNode } from "react";
import { useTheme } from "../hooks/use-theme";
import { useAccent } from "../hooks/use-accent";
import { useContrast } from "../hooks/use-contrast";
import { useReducedMotion } from "../hooks/use-reduced-motion";

/**
 * Subscribes to theme/accent/contrast/reduced-motion at the app root.
 *
 * The hooks themselves are independently usable; this is convenience.
 * We do NOT share a context — each hook owns its own state to avoid
 * render storms across the tree (see docs/design/08-theming.md).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  useTheme();
  useAccent();
  useContrast();
  useReducedMotion();
  return <>{children}</>;
}
