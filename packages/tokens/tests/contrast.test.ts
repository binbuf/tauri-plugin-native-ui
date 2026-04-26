import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseColor(value: string): RGB {
  const v = value.trim();
  if (v.startsWith("#")) {
    const hex = v.slice(1);
    const expanded =
      hex.length === 3
        ? hex.split("").map((c) => c + c).join("")
        : hex.padEnd(6, "0");
    return {
      r: parseInt(expanded.slice(0, 2), 16),
      g: parseInt(expanded.slice(2, 4), 16),
      b: parseInt(expanded.slice(4, 6), 16),
    };
  }
  const m = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (m) return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  throw new Error(`Cannot parse color: ${value}`);
}

function luminance({ r, g, b }: RGB): number {
  const ch = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrast(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

async function loadVars(scheme: "light" | "dark"): Promise<Map<string, string>> {
  const css = await readFile(
    resolve(__dirname, `../dist/css/scheme-${scheme}.css`),
    "utf8",
  );
  const out = new Map<string, string>();
  const re = /--([a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) out.set(m[1], m[2].trim());
  return out;
}

describe.each(["light", "dark"] as const)("WCAG AA contrast (%s)", (scheme) => {
  const pairs: { fg: string; bg: string; min: number }[] = [
    { fg: "nui-color-fg", bg: "nui-color-bg", min: 4.5 },
    { fg: "nui-color-fg", bg: "nui-color-card-bg", min: 4.5 },
    { fg: "nui-color-fg", bg: "nui-color-headerbar-bg", min: 4.5 },
    { fg: "nui-color-fg", bg: "nui-color-sidebar-bg", min: 4.5 },
    { fg: "nui-color-muted", bg: "nui-color-bg", min: 4.5 },
  ];

  for (const { fg, bg, min } of pairs) {
    it(`--${fg} on --${bg} >= ${min}:1`, async () => {
      const vars = await loadVars(scheme);
      const fgVal = vars.get(fg);
      const bgVal = vars.get(bg);
      expect(fgVal, `--${fg} not found`).toBeDefined();
      expect(bgVal, `--${bg} not found`).toBeDefined();
      const ratio = contrast(parseColor(fgVal!), parseColor(bgVal!));
      expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
    });
  }
});
