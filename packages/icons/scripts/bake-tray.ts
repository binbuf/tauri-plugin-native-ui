// Rasterise tray-icon SVGs to PNG bitmaps for the Rust tray reconciler.
//
// The Rust crate's `src/icons.rs` reads these via `include_bytes!` under
// the `tray-icons` Cargo feature. Each logical name produces:
//
//   src/sprite/tray/<name>-16.png   (1× density)
//   src/sprite/tray/<name>-32.png   (2× / HiDPI)
//
// macOS treats tray icons as **template images** (single-channel alpha
// mask). We render a black-on-transparent SVG and let AppKit invert as
// needed; the reconciler sets `template: true` per
// `docs/design/09-icons.md § tray icons`.
//
// `sharp` is loaded dynamically so the package's other build steps
// (`build`, `build:sprite`) keep working without it. `sharp` ships as a
// platform-specific prebuilt binary that consumers and CI install once;
// the script throws a friendly error if it's missing.
//
// Source SVGs live in `scripts/tray-sources/<name>.svg`. The set mirrors
// `TRAY_BITMAP_NAMES` in `src/index.ts`.

import { readFile, mkdir, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, "..");

const SOURCE_DIR = join(__dirname, "tray-sources");
const OUTPUT_DIR = join(ROOT, "src", "sprite", "tray");
const SIZES = [16, 32] as const;

interface SharpModule {
  default: (input: Buffer) => {
    resize: (w: number, h: number) => {
      png: () => { toBuffer: () => Promise<Buffer> };
    };
  };
}

async function loadSharp(): Promise<SharpModule["default"]> {
  try {
    // `sharp` is an optional native dep — typecheck without it installed by
    // going through a string variable so TypeScript doesn't try to resolve
    // the module specifier statically.
    const moduleSpecifier = "sharp";
    const mod = (await import(/* @vite-ignore */ moduleSpecifier)) as unknown as SharpModule;
    return mod.default;
  } catch (err) {
    throw new Error(
      "[icons:bake-tray] `sharp` is not installed. Add it as a devDependency: " +
        "`pnpm --filter @native-ui/icons add -D sharp`. Original error: " +
        (err instanceof Error ? err.message : String(err)),
    );
  }
}

async function main(): Promise<void> {
  if (!existsSync(SOURCE_DIR)) {
    console.log(
      `[icons:bake-tray] no source dir at ${SOURCE_DIR}; skipping tray bake. ` +
        `Tray bitmaps remain whatever is currently checked into ${OUTPUT_DIR}.`,
    );
    return;
  }
  const files = (await readdir(SOURCE_DIR)).filter((f) => f.endsWith(".svg"));
  if (files.length === 0) {
    console.log("[icons:bake-tray] no SVG sources found; skipping.");
    return;
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  const sharp = await loadSharp();

  for (const file of files) {
    const name = file.replace(/\.svg$/, "");
    const svg = await readFile(join(SOURCE_DIR, file));
    for (const size of SIZES) {
      const out = await sharp(svg).resize(size, size).png().toBuffer();
      const target = join(OUTPUT_DIR, `${name}-${size}.png`);
      await writeFile(target, out);
      console.log(`[icons:bake-tray] wrote ${target}`);
    }
  }
}

main().catch((err) => {
  console.error("[icons:bake-tray] failed:", err);
  process.exit(1);
});
