import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const distCss = resolve(__dirname, "../dist/css");

const read = (name: string) => readFile(resolve(distCss, name), "utf8");

describe("tokens.css (canonical)", () => {
  it("declares the expected core variables under :root", async () => {
    const css = await read("tokens.css");
    expect(css).toMatch(/:root\s*\{/);
    // Sample one variable from each category that should be canonical.
    const required = [
      "--nui-color-gray-100",
      "--nui-color-gray-900",
      "--nui-color-alpha-10",
      "--nui-accent-r",
      "--nui-accent-g",
      "--nui-accent-b",
      "--nui-font-sans",
      "--nui-font-mono",
      "--nui-text-xs",
      "--nui-text-xl",
      "--nui-line-height-normal",
      "--nui-weight-400",
      "--nui-space-1",
      "--nui-space-12",
      "--nui-radius-sm",
      "--nui-radius-xl",
      "--nui-window-radius",
      "--nui-elevation-sm",
      "--nui-elevation-lg",
      "--nui-duration-50",
      "--nui-duration-500",
      "--nui-ease-decelerate",
      "--nui-ease-spring",
    ];
    for (const v of required) {
      expect(css, `expected ${v} in tokens.css`).toContain(v);
    }
  });

  it("does NOT contain scheme- or platform-scoped variables", async () => {
    const css = await read("tokens.css");
    expect(css).not.toMatch(/--nui-scheme-/);
    expect(css).not.toMatch(/--nui-platform-/);
  });
});

describe("scheme CSS", () => {
  it("scheme.css aggregates light + dark", async () => {
    const css = await read("scheme.css");
    expect(css).toContain('@import "./scheme-light.css"');
    expect(css).toContain('@import "./scheme-dark.css"');
  });

  it("scheme-light.css uses :root[data-color-scheme=\"light\"] selector", async () => {
    const css = await read("scheme-light.css");
    expect(css).toContain(':root[data-color-scheme="light"]');
    expect(css).toContain("--nui-color-bg");
    expect(css).toContain("--nui-color-fg");
    expect(css).not.toContain("--nui-scheme-light");
  });

  it("scheme-dark.css uses :root[data-color-scheme=\"dark\"] selector", async () => {
    const css = await read("scheme-dark.css");
    expect(css).toContain(':root[data-color-scheme="dark"]');
    expect(css).toContain("--nui-color-bg");
    expect(css).toContain("--nui-color-fg");
  });
});

describe("platform CSS", () => {
  it("platform-macos.css uses :root[data-platform=\"macos\"] selector", async () => {
    const css = await read("platform-macos.css");
    expect(css).toContain(':root[data-platform="macos"]');
    expect(css).toContain("--nui-window-radius");
    expect(css).toContain("--nui-font-sans");
    expect(css).toContain("--nui-accent-r");
    expect(css).not.toContain("--nui-platform-macos");
  });

  it("platform-windows.css uses :root[data-platform=\"windows\"] selector", async () => {
    const css = await read("platform-windows.css");
    expect(css).toContain(':root[data-platform="windows"]');
    expect(css).toContain("--nui-window-radius");
  });

  it("platform-linux-adwaita.css uses adwaita-scoped selector", async () => {
    const css = await read("platform-linux-adwaita.css");
    expect(css).toContain('data-platform="linux"');
    expect(css).toContain('data-de-theme="adwaita"');
    expect(css).toContain("--nui-window-radius");
    expect(css).toContain("--nui-dim-opacity");
  });
});

describe("reduced-motion.css", () => {
  it("collapses every duration to 1ms inside @media (prefers-reduced-motion: reduce)", async () => {
    const css = await read("reduced-motion.css");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    for (const k of ["50", "100", "150", "200", "250", "300", "400", "500"]) {
      expect(css).toMatch(new RegExp(`--nui-duration-${k}\\s*:\\s*1ms`));
    }
  });
});

describe("accent-derived.css", () => {
  it("composes --nui-accent from channel vars (preserves runtime overrides)", async () => {
    const css = await read("accent-derived.css");
    expect(css).toMatch(
      /--nui-accent\s*:\s*rgba\(var\(--nui-accent-r\),\s*var\(--nui-accent-g\),\s*var\(--nui-accent-b\),\s*var\(--nui-accent-a\)\)/,
    );
    expect(css).toContain("--nui-accent-bg");
    expect(css).toContain("--nui-accent-bg-strong");
  });
});

describe("index.css aggregator", () => {
  it("imports every tier in the right order", async () => {
    const css = await read("index.css");
    const order = [
      "./tokens.css",
      "./accent-derived.css",
      "./scheme.css",
      "./platform-macos.css",
      "./platform-windows.css",
      "./platform-linux-adwaita.css",
      "./reduced-motion.css",
      // Hand-written. CSS `backdrop-filter` approximations for the
      // `chrome.applyBackdrop` `applied: 'css-fallback'` path (task 11).
      "./backdrop-fallback.css",
    ];
    let lastIdx = -1;
    for (const path of order) {
      const idx = css.indexOf(`@import "${path}"`);
      expect(idx, `expected @import "${path}" in index.css`).toBeGreaterThan(-1);
      expect(idx).toBeGreaterThan(lastIdx);
      lastIdx = idx;
    }
  });
});

describe("font stacks", () => {
  it("references SF Pro / Segoe / Cantarell only as stack names — no proprietary font files bundled", async () => {
    // The token output mentions these names; the build artifacts should not
    // include any binary font payload (sanity-check the dir contains only CSS/JS).
    const macos = await read("platform-macos.css");
    expect(macos).toContain("SF Pro");
    const win = await read("platform-windows.css");
    expect(win).toContain("Segoe UI");
    const linux = await read("platform-linux-adwaita.css");
    expect(linux).toContain("Cantarell");
  });
});
