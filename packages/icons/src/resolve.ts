// SPDX-License-Identifier: MIT OR Apache-2.0

// Layered icon resolution. Public entry point of the platform-agnostic
// half of `@native-ui/icons`. See `docs/design/09-icons.md § layered runtime resolution`.
//
// The resolver is *deliberately stateless* — every call walks the registry
// + the font-detection cache + the requested platform. That keeps it easy
// to test (no boot order) and easy to reason about when consumers pass an
// explicit `platform` to bypass the auto-detect.

import { hasSegoeFluentIcons, hasSfPro } from "./detect";
import type { IconPlatform } from "./platform";
import { registry, type IconEntry } from "./registry";

export type ResolvedIconKind = "font" | "svg";

export interface ResolvedIcon {
  /** Render strategy. Drives which JSX branch the React `<Icon>` picks. */
  kind: ResolvedIconKind;
  /** Font-family name. Set when `kind === "font"`. */
  family?: string;
  /** Single PUA character. Set when `kind === "font"`. */
  char?: string;
  /**
   * Source identifier when `kind === "svg"`. Possible shapes:
   *
   *  - `sprite:<id>`     — render via `<use href="#nui-icon-<id>" />` against
   *                        the chrome sprite injected by `bootstrap()`.
   *  - `lucide:<name>`   — peer-dep import-specifier the build step turns
   *                        into a tree-shaken bundle.
   *  - `phosphor:<name>` — same.
   *  - `fluent:<name>`   — same.
   *  - `adwaita:<name>`  — only when the Adwaita opt-in dep is installed.
   *
   * The React adapter knows how to render `sprite:` directly; the others go
   * through the build-time barrel generated alongside the registry.
   */
  source?: string;
}

export interface ResolveOptions {
  /**
   * Whether to consider system fonts. Default `true`. Tests use `false` to
   * force the SVG branch without mocking `document.fonts.check`.
   */
  allowSystemFont?: boolean;
}

/**
 * Resolve a logical icon name to a render plan for the given platform.
 *
 * Throws on unknown names — typo'd icon names should be loud failures, not
 * silently rendered as missing glyphs. The pre-commit hook
 * (`docs/design/14-risks.md § risk 7`) statically grep-checks consumer code
 * against `iconNames()` so most typos are caught before this throws at
 * runtime.
 */
export function resolve(
  name: string,
  platform: IconPlatform,
  options: ResolveOptions = {},
): ResolvedIcon {
  const entry: IconEntry | undefined = registry[name];
  if (!entry) {
    throw new Error(`[native-ui/icons] unknown icon: ${name}`);
  }

  const allowFont = options.allowSystemFont ?? true;

  if (allowFont && platform === "mac" && entry.mac.font && hasSfPro()) {
    return {
      kind: "font",
      family: entry.mac.font.family,
      char: entry.mac.font.char,
    };
  }
  if (allowFont && platform === "win" && entry.win.font && hasSegoeFluentIcons()) {
    return {
      kind: "font",
      family: entry.win.font.family,
      char: entry.win.font.char,
    };
  }
  if (platform === "linux" && entry.linux.svg) {
    // Adwaita identifier — peer-dep gated. The Icon component degrades to
    // `linux.svgFallback` if the symbol isn't present in the sprite at
    // render time; here we still surface the Adwaita ID so a consumer that
    // installs the Adwaita pack gets the platform-flavored set.
    return { kind: "svg", source: entry.linux.svg };
  }

  // Fallback chain: platform-flavored SVG → generic Lucide.
  const platformBranch = entry[platform];
  const fallback =
    "svgFallback" in platformBranch && platformBranch.svgFallback
      ? platformBranch.svgFallback
      : entry.generic.svg;
  return { kind: "svg", source: fallback };
}

/**
 * Sprite-id helper. Returns the bare identifier when `source` is a
 * `sprite:<id>` reference; `null` otherwise. The React component uses it
 * to decide between the cheap `<use>` render path and the
 * peer-dep-loader path.
 */
export function spriteIdOf(source: string | undefined): string | null {
  if (!source) return null;
  if (!source.startsWith("sprite:")) return null;
  return source.slice("sprite:".length);
}
