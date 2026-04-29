// SPDX-License-Identifier: MIT OR Apache-2.0

// Runtime font-availability checks for the layered icon resolver.
//
// `document.fonts.check` returns `true` only when the named font is known to
// FontFace, which on a Tauri webview corresponds to "the system has it
// installed". We cache the result on first call because:
//
//  - Repeated string-based font lookups are surprisingly hot in a tight loop
//    (a 1500-icon docs page calls this once per `<Icon>`).
//  - Fonts don't appear or disappear at runtime in a Tauri app — bootstrap
//    is the only sensible cache-bust point. Consumers that hot-install fonts
//    can call `resetFontCapabilityCache()` to force re-detection.
//
// Per `docs/design/09-icons.md § runtime detection helpers`, the cache also
// underpins the `iconCapabilitiesChanged` event the design contemplates.
// We don't emit that today — see "Out of scope" in `docs/tasks/18-icons-package.md`.

interface FontCache {
  sfPro?: boolean;
  segoeFluent?: boolean;
}

const cache: FontCache = {};

/**
 * Whether the running OS exposes "SF Pro Text". Cached after first call.
 *
 * SSR-safe: returns `false` when `document.fonts` is unavailable.
 */
export function hasSfPro(): boolean {
  if (cache.sfPro === undefined) {
    cache.sfPro = checkFont('1em "SF Pro Text"');
  }
  return cache.sfPro;
}

/**
 * Whether the running OS exposes "Segoe Fluent Icons" (Win 11 only).
 * Cached after first call. SSR-safe.
 */
export function hasSegoeFluentIcons(): boolean {
  if (cache.segoeFluent === undefined) {
    cache.segoeFluent = checkFont('1em "Segoe Fluent Icons"');
  }
  return cache.segoeFluent;
}

/**
 * Force a re-check on the next `hasSfPro` / `hasSegoeFluentIcons` call. Used
 * by tests and by consumers that install fonts at runtime.
 */
export function resetFontCapabilityCache(): void {
  cache.sfPro = undefined;
  cache.segoeFluent = undefined;
}

function checkFont(spec: string): boolean {
  if (typeof document === "undefined" || !document.fonts) return false;
  try {
    return document.fonts.check(spec);
  } catch {
    // `document.fonts.check` throws on malformed font specs; defensive
    // catch — a font we don't have is a `false`, never a thrown error.
    return false;
  }
}
