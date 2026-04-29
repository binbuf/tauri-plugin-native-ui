// SPDX-License-Identifier: MIT OR Apache-2.0

// React `<Icon>` — the only component the icons package surfaces.
//
// Rendering strategy:
//
//   1. Resolve the logical name + platform via `resolve()`.
//   2. If the result is a font glyph, render `<span>` with the right
//      `font-family` + character. The OS font does the work.
//   3. If the result is a sprite-backed SVG, render `<svg><use href="#nui-icon-..." />`
//      against the sprite injected at `bootstrap()` time.
//   4. If the result is a peer-dep specifier (`lucide:`, `phosphor:`, …),
//      render an empty placeholder `<svg>` for the MVP. The build-time
//      barrel that wires the actual peer-dep glyph is task-19+ work.
//
// The accessibility branch follows `docs/design/09-icons.md § <Icon> component`:
//   - With `aria-label` → `role="img"`.
//   - Without          → `aria-hidden="true"`.
//
// Per-subtree platform override: `<Icon>` reads `closest('[data-platform-override]')`
// before `detectIconPlatform()`. This is *only* respected by `<Icon>` —
// chrome / theme decisions ignore it. See the saved guidance "Two chrome
// modes, no skin tool".

import { useMemo, useRef, useEffect, useState, type CSSProperties } from "react";
import { detectIconPlatform, type IconPlatform } from "../platform";
import { resolve, spriteIdOf, type ResolvedIcon } from "../resolve";

export type IconWeight =
  | "thin"
  | "light"
  | "regular"
  | "bold"
  | "fill"
  | "duotone";

export interface IconProps {
  /** Logical name from the registry. Throws if unknown. */
  name: string;
  /**
   * Platform pin. Default `"auto"` reads from
   * `<html data-platform>` (set by `bootstrap()`). Setting an explicit
   * value re-targets the resolver only — it does not propagate.
   */
  platform?: "auto" | IconPlatform;
  /** Pixel size; default 16. Applied to both font and SVG branches. */
  size?: number;
  /** Phosphor weight passthrough. Ignored on the font branch. */
  weight?: IconWeight;
  className?: string;
  style?: CSSProperties;
  /**
   * When set, `<Icon>` renders `role="img"` and surfaces the label to AT.
   * When unset, the icon is treated as decorative (`aria-hidden`).
   */
  "aria-label"?: string;
  /** Click handler — convenience for use inside non-button toolbar slots. */
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
}

const DATA_OVERRIDE_ATTR = "data-platform-override";

export function Icon(props: IconProps) {
  const {
    name,
    platform = "auto",
    size = 16,
    weight: _weight = "regular",
    className,
    style,
    "aria-label": ariaLabel,
    onClick,
  } = props;

  // Render-side platform override — picked up from the closest ancestor
  // that carries `data-platform-override`. We capture it after mount via a
  // ref + state so the resolver runs once with the real value (jsdom and
  // browsers both have `Element.closest` post-mount).
  const ref = useRef<Element | null>(null);
  const [overridePlatform, setOverridePlatform] = useState<IconPlatform | null>(
    null,
  );
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const ancestor = node.closest(`[${DATA_OVERRIDE_ATTR}]`);
    const raw = ancestor?.getAttribute(DATA_OVERRIDE_ATTR);
    if (raw === "mac" || raw === "win" || raw === "linux" || raw === "generic") {
      setOverridePlatform(raw);
    } else {
      setOverridePlatform(null);
    }
  }, [name, platform]);

  const target: IconPlatform = useMemo(() => {
    if (platform !== "auto") return platform;
    if (overridePlatform) return overridePlatform;
    return detectIconPlatform();
  }, [platform, overridePlatform]);

  const entry: ResolvedIcon = useMemo(() => resolve(name, target), [name, target]);

  const decorative = !ariaLabel;
  const a11y = decorative
    ? { "aria-hidden": true as const }
    : { role: "img" as const, "aria-label": ariaLabel };

  if (entry.kind === "font") {
    return (
      <span
        ref={ref as unknown as React.RefObject<HTMLSpanElement>}
        className={`nui-icon nui-icon-font${className ? ` ${className}` : ""}`}
        style={{
          fontFamily: entry.family,
          fontSize: size,
          width: size,
          height: size,
          lineHeight: 1,
          ...style,
        }}
        data-nui-icon
        onClick={onClick}
        {...a11y}
      >
        {entry.char}
      </span>
    );
  }

  const spriteId = spriteIdOf(entry.source);
  return (
    <svg
      ref={ref as unknown as React.RefObject<SVGSVGElement>}
      className={`nui-icon${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={style}
      onClick={onClick as unknown as React.MouseEventHandler<SVGSVGElement>}
      data-source={entry.source}
      data-nui-icon
      {...a11y}
    >
      {spriteId ? (
        <use href={`#nui-icon-${spriteId}`} />
      ) : (
        // Non-sprite source (lucide:, phosphor:, fluent:, adwaita:). The MVP
        // intentionally renders an empty `<svg>` rather than throwing or
        // hard-importing a peer dep. Acceptance: "renders without errors on
        // all three platforms" — the consumer's bundler wires the actual
        // glyph into a `<symbol>` it injects alongside the chrome sprite.
        // Until that lands, the empty box keeps layout stable.
        null
      )}
    </svg>
  );
}
