// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect } from "react";
import { trayApplyDeclarative, type TraySchema } from "@native-ui/tauri";

/**
 * Push a [`TraySchema`] to the Rust reconciler whenever the schema's
 * JSON-stringified identity changes. Pass `null` to suppress applies (e.g.
 * during a session where the consumer hasn't decided to show a tray icon
 * yet) — the reconciler is left untouched.
 *
 * The hook intentionally fires from a `useEffect` (not on render) so React
 * Strict Mode's double-render in dev doesn't double-apply on mount; the
 * stringified schema dependency is the right cache key because every field
 * is structurally serializable (no functions, no DOM nodes).
 *
 * Errors are logged but not re-thrown — `useTray` is a fire-and-forget
 * effect, and there's no React surface to surface a tray-apply failure to.
 * Consumers that need failure visibility should call `trayApplyDeclarative`
 * directly and `await` it.
 */
export function useTray(schema: TraySchema | null): void {
  useEffect(() => {
    if (!schema) return;
    trayApplyDeclarative(schema).catch((err: unknown) => {
      console.error("[native-ui] trayApplyDeclarative failed:", err);
    });
    // Stringify so callers don't have to memoize the schema object themselves.
  }, [schema ? JSON.stringify(schema) : null]);
}
