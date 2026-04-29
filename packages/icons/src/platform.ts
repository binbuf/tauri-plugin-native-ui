// SPDX-License-Identifier: MIT OR Apache-2.0

// Platform key the icon resolver dispatches on.
//
// Decoupled from `@native-ui/tauri`'s `OperatingSystem` (which carries
// `"macos" | "windows" | "linux"`) by mapping at the call boundary. Two
// reasons:
//
//  1. Avoid a hard import on `@native-ui/react` — the icons package wants to
//     be standalone for unit tests and for consumers that ship icons without
//     bootstrapping the chrome layer. The dataset attribute the React
//     adapter writes (`<html data-platform="macos">`) is the source of truth
//     post-bootstrap; we read it here.
//  2. Surface a `"generic"` value the public API can pin to. The OS enum has
//     no slot for that — it's a deliberate icon-package concept that maps
//     onto "always Lucide".
//
// Per the saved guidance "Two chrome modes, no skin tool", this is **not** a
// runtime platform override — `<Icon platform="mac" />` only re-targets the
// icon resolver, not the chrome / theme decisions made at `bootstrap()` time.
export type IconPlatform = "mac" | "win" | "linux" | "generic";

/**
 * Read the platform attribute the React adapter's `bootstrap()` writes onto
 * `<html>`. Falls back to a `navigator.userAgent` sniff so unit tests and
 * consumers that defer `bootstrap()` still get a reasonable default.
 */
export function detectIconPlatform(): IconPlatform {
  if (typeof document !== "undefined") {
    const dataset = document.documentElement.dataset.platform;
    if (dataset === "macos") return "mac";
    if (dataset === "windows") return "win";
    if (dataset === "linux") return "linux";
  }
  if (typeof navigator !== "undefined") {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes("mac")) return "mac";
    if (ua.includes("windows") || ua.includes("win64") || ua.includes("win32"))
      return "win";
    if (ua.includes("linux") || ua.includes("x11")) return "linux";
  }
  return "generic";
}
