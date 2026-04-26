import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import StyleDictionary from "style-dictionary";
import type { TransformedToken } from "style-dictionary/types";
import { scopedCssFormat } from "./formats/scoped-css.js";
import {
  tokensObjectJsFormat,
  tokensObjectDtsFormat,
} from "./formats/tokens-object.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PREFIX = "nui";

// Token paths whose first segment marks them as platform- or scheme-scoped.
// These must be filtered out of the base `tokens.css` and the JS export so
// that consumers only see the canonical (platform-agnostic) tokens.
const SCHEME_ROOT = "scheme";
const PLATFORM_PREFIX = "platform-";

const isScheme = (t: TransformedToken) => t.path[0] === SCHEME_ROOT;
const isPlatform = (t: TransformedToken) =>
  typeof t.path[0] === "string" && t.path[0].startsWith(PLATFORM_PREFIX);
const isCanonical = (t: TransformedToken) => !isScheme(t) && !isPlatform(t);

StyleDictionary.registerFormat(scopedCssFormat);
StyleDictionary.registerFormat(tokensObjectJsFormat);
StyleDictionary.registerFormat(tokensObjectDtsFormat);

StyleDictionary.registerFilter({
  name: "filter/canonical",
  filter: isCanonical,
});

const makePlatformFilter = (key: string) => ({
  name: `filter/platform-${key}`,
  filter: (t: TransformedToken) => t.path[0] === `${PLATFORM_PREFIX}${key}`,
});

StyleDictionary.registerFilter(makePlatformFilter("macos"));
StyleDictionary.registerFilter(makePlatformFilter("windows"));
StyleDictionary.registerFilter(makePlatformFilter("linux-adwaita"));

StyleDictionary.registerFilter({
  name: "filter/scheme-light",
  filter: (t) => t.path[0] === SCHEME_ROOT && t.path[1] === "light",
});
StyleDictionary.registerFilter({
  name: "filter/scheme-dark",
  filter: (t) => t.path[0] === SCHEME_ROOT && t.path[1] === "dark",
});

const sd = new StyleDictionary({
  // SD uses fast-glob, which on Windows requires forward-slash globs.
  source: ["tokens/**/*.json"],
  usesDtcg: true,
  log: { warnings: "warn", verbosity: "default" },
  platforms: {
    "css-base": {
      transformGroup: "css",
      prefix: PREFIX,
      buildPath: "dist/css/",
      files: [
        {
          destination: "tokens.css",
          format: "css/variables",
          filter: "filter/canonical",
          options: { selector: ":root", outputReferences: false },
        },
      ],
    },
    "css-scheme-light": {
      transformGroup: "css",
      prefix: PREFIX,
      buildPath: "dist/css/",
      files: [
        {
          destination: "scheme-light.css",
          format: "css/variables-scoped",
          filter: "filter/scheme-light",
          options: {
            selector: ':root[data-color-scheme="light"]',
            stripPathSegments: 2,
            prefix: PREFIX,
          },
        },
      ],
    },
    "css-scheme-dark": {
      transformGroup: "css",
      prefix: PREFIX,
      buildPath: "dist/css/",
      files: [
        {
          destination: "scheme-dark.css",
          format: "css/variables-scoped",
          filter: "filter/scheme-dark",
          options: {
            selector: ':root[data-color-scheme="dark"]',
            stripPathSegments: 2,
            prefix: PREFIX,
          },
        },
      ],
    },
    "css-platform-macos": {
      transformGroup: "css",
      prefix: PREFIX,
      buildPath: "dist/css/",
      files: [
        {
          destination: "platform-macos.css",
          format: "css/variables-scoped",
          filter: "filter/platform-macos",
          options: {
            selector: ':root[data-platform="macos"]',
            stripPathSegments: 1,
            prefix: PREFIX,
          },
        },
      ],
    },
    "css-platform-windows": {
      transformGroup: "css",
      prefix: PREFIX,
      buildPath: "dist/css/",
      files: [
        {
          destination: "platform-windows.css",
          format: "css/variables-scoped",
          filter: "filter/platform-windows",
          options: {
            selector: ':root[data-platform="windows"]',
            stripPathSegments: 1,
            prefix: PREFIX,
          },
        },
      ],
    },
    "css-platform-linux-adwaita": {
      transformGroup: "css",
      prefix: PREFIX,
      buildPath: "dist/css/",
      files: [
        {
          destination: "platform-linux-adwaita.css",
          format: "css/variables-scoped",
          filter: "filter/platform-linux-adwaita",
          options: {
            selector:
              ':root[data-platform="linux"][data-de-theme="adwaita"]',
            stripPathSegments: 1,
            prefix: PREFIX,
          },
        },
      ],
    },
    js: {
      transformGroup: "js",
      prefix: PREFIX,
      buildPath: "dist/js/",
      files: [
        {
          destination: "tokens.js",
          format: "javascript/tokens-object",
          filter: "filter/canonical",
        },
        {
          destination: "tokens.d.ts",
          format: "typescript/tokens-object",
          filter: "filter/canonical",
        },
      ],
    },
  },
});

await sd.buildAllPlatforms();

// Hand-emit small CSS files that are not 1:1 derived from tokens:
//   - scheme.css: aggregates light + dark
//   - reduced-motion.css: collapses durations under @media query
//   - accent-derived.css: rgba composition that must reference channel vars
//   - index.css: top-level @import aggregator
const cssDir = resolve(__dirname, "dist/css");
await mkdir(cssDir, { recursive: true });

await writeFile(
  resolve(cssDir, "scheme.css"),
  [
    "/* AUTO-GENERATED — see packages/tokens/build.config.ts */",
    '@import "./scheme-light.css";',
    '@import "./scheme-dark.css";',
    "",
  ].join("\n"),
);

const durationKeys = ["50", "100", "150", "200", "250", "300", "400", "500"];
await writeFile(
  resolve(cssDir, "reduced-motion.css"),
  [
    "/* AUTO-GENERATED — see packages/tokens/build.config.ts */",
    "@media (prefers-reduced-motion: reduce) {",
    "  :root {",
    ...durationKeys.map((k) => `    --${PREFIX}-duration-${k}: 1ms;`),
    "  }",
    "}",
    "",
  ].join("\n"),
);

await writeFile(
  resolve(cssDir, "accent-derived.css"),
  [
    "/* AUTO-GENERATED — see packages/tokens/build.config.ts */",
    "/* Derived rgba values that must reference --nui-accent-* channels at runtime. */",
    ":root {",
    `  --${PREFIX}-accent: rgba(var(--${PREFIX}-accent-r), var(--${PREFIX}-accent-g), var(--${PREFIX}-accent-b), var(--${PREFIX}-accent-a));`,
    `  --${PREFIX}-accent-bg: rgba(var(--${PREFIX}-accent-r), var(--${PREFIX}-accent-g), var(--${PREFIX}-accent-b), 0.12);`,
    `  --${PREFIX}-accent-bg-strong: rgba(var(--${PREFIX}-accent-r), var(--${PREFIX}-accent-g), var(--${PREFIX}-accent-b), 0.24);`,
    "}",
    "",
  ].join("\n"),
);

await writeFile(
  resolve(cssDir, "index.css"),
  [
    "/* AUTO-GENERATED — see packages/tokens/build.config.ts */",
    '@import "./tokens.css";',
    '@import "./accent-derived.css";',
    '@import "./scheme.css";',
    '@import "./platform-macos.css";',
    '@import "./platform-windows.css";',
    '@import "./platform-linux-adwaita.css";',
    '@import "./reduced-motion.css";',
    "",
  ].join("\n"),
);

console.log("✓ tokens build complete");
