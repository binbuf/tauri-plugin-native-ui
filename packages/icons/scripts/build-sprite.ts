// Compose the bundled chrome SVG sprite from per-icon sources.
//
// Today the sprite is *hand-authored* in `src/sprite/chrome.svg` because the
// chrome-essential set is small (~10 names) and the geometry is simple
// enough to inline. This script keeps a path forward for when chrome
// gains, e.g., the Win 11 Snap-Layouts overlay glyphs or the macOS
// stop-light fill states — at that point the per-icon sources go in
// `scripts/sprite-sources/` and this script concatenates them into a
// single sprite at build time.
//
// Run via `pnpm --filter @native-ui/icons build:sprite`. Idempotent: if
// the source dir is empty (the MVP state), the script no-ops and exits 0.

import { readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, "..");

const SOURCE_DIR = join(__dirname, "sprite-sources");
const OUTPUT = join(ROOT, "src", "sprite", "chrome.svg");

interface SymbolSource {
  id: string;
  body: string;
}

async function loadSources(): Promise<SymbolSource[]> {
  if (!existsSync(SOURCE_DIR)) return [];
  const files = await readdir(SOURCE_DIR);
  const sources: SymbolSource[] = [];
  for (const file of files) {
    if (!file.endsWith(".svg")) continue;
    const id = file.replace(/\.svg$/, "");
    const raw = await readFile(join(SOURCE_DIR, file), "utf8");
    // Strip the outer `<svg>` shell — we want only the geometry to wrap in
    // a `<symbol id="nui-icon-...">`. Tolerate per-file viewBox attrs by
    // re-emitting them on the symbol.
    const viewBoxMatch = raw.match(/viewBox="([^"]+)"/);
    const viewBox = viewBoxMatch?.[1] ?? "0 0 24 24";
    const body = raw
      .replace(/<\?xml[^>]*\?>/, "")
      .replace(/<!DOCTYPE[^>]*>/, "")
      .replace(/<svg[^>]*>/, "")
      .replace(/<\/svg>/, "")
      .trim();
    sources.push({
      id,
      body: `<symbol id="nui-icon-${id}" viewBox="${viewBox}">${body}</symbol>`,
    });
  }
  return sources;
}

function compose(symbols: SymbolSource[]): string {
  const header =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" ` +
    `style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">\n`;
  const footer = `\n</svg>\n`;
  return header + symbols.map((s) => s.body).join("\n") + footer;
}

async function main(): Promise<void> {
  const sources = await loadSources();
  if (sources.length === 0) {
    console.log("[icons:build-sprite] no per-icon sources found; keeping hand-authored sprite intact.");
    return;
  }
  const composed = compose(sources);
  await writeFile(OUTPUT, composed, "utf8");
  console.log(`[icons:build-sprite] wrote ${sources.length} symbols to ${OUTPUT}`);
}

main().catch((err) => {
  console.error("[icons:build-sprite] failed:", err);
  process.exit(1);
});
