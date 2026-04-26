/**
 * Asserts every text-on-background pair from the built scheme CSS meets WCAG
 * AA: 4.5:1 for normal text, 3:1 for large text. Runs as part of `pnpm build`
 * and exits non-zero on any violation.
 *
 * Method: parses dist/css/scheme-light.css and scheme-dark.css, extracts the
 * scheme-scoped variables, and checks the canonical fg-on-bg / muted-on-bg /
 * fg-on-card / fg-on-headerbar / fg-on-sidebar pairs.
 */
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distCss = resolve(__dirname, "../dist/css");

interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseColor(value: string): RGB {
  const v = value.trim();
  // #rgb / #rrggbb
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
  if (m) {
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  }
  throw new Error(`Cannot parse color: ${value}`);
}

/**
 * Composite a color (which may have alpha) over a solid background using
 * source-over alpha blending. We use this for `--nui-color-hairline` (rgba)
 * which is meaningless without context.
 */
function composite(fg: RGB, fgA: number, bg: RGB): RGB {
  return {
    r: Math.round(fg.r * fgA + bg.r * (1 - fgA)),
    g: Math.round(fg.g * fgA + bg.g * (1 - fgA)),
    b: Math.round(fg.b * fgA + bg.b * (1 - fgA)),
  };
}

function relativeLuminance({ r, g, b }: RGB): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function extractVars(css: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /--([a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    out.set(m[1], m[2].trim());
  }
  return out;
}

interface Pair {
  fg: string;
  bg: string;
  large?: boolean;
}

const PAIRS: Pair[] = [
  { fg: "nui-color-fg", bg: "nui-color-bg" },
  { fg: "nui-color-muted", bg: "nui-color-bg" },
  { fg: "nui-color-fg", bg: "nui-color-card-bg" },
  { fg: "nui-color-fg", bg: "nui-color-headerbar-bg" },
  { fg: "nui-color-fg", bg: "nui-color-sidebar-bg" },
];

function colorOf(vars: Map<string, string>, name: string, bg?: RGB): RGB {
  const raw = vars.get(name);
  if (!raw) throw new Error(`Variable --${name} not found in scheme CSS`);
  // alpha-composite if needed and a bg is provided
  const m = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)/);
  if (m && m[4] !== undefined && bg) {
    const alpha = Number(m[4]);
    return composite(
      { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) },
      alpha,
      bg,
    );
  }
  return parseColor(raw);
}

async function checkScheme(scheme: "light" | "dark"): Promise<string[]> {
  const css = await readFile(resolve(distCss, `scheme-${scheme}.css`), "utf8");
  const vars = extractVars(css);
  const errors: string[] = [];

  for (const pair of PAIRS) {
    const bg = colorOf(vars, pair.bg);
    const fg = colorOf(vars, pair.fg, bg);
    const ratio = contrastRatio(fg, bg);
    const required = pair.large ? 3 : 4.5;
    const ok = ratio >= required;
    const status = ok ? "✓" : "✗";
    const line = `  ${status} [${scheme}] --${pair.fg} on --${pair.bg}: ${ratio.toFixed(2)}:1 (need ${required}:1)`;
    console.log(line);
    if (!ok) errors.push(line.trim());
  }
  return errors;
}

const errors = [...(await checkScheme("light")), ...(await checkScheme("dark"))];

if (errors.length > 0) {
  console.error(`\nWCAG AA contrast violations (${errors.length}):`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}

console.log("\n✓ all contrast pairs meet WCAG AA");
