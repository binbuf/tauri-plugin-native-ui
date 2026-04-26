import type { Format } from "style-dictionary/types";

/**
 * Emits CSS custom properties inside a caller-supplied selector, optionally
 * stripping leading path segments. Used for `:root[data-color-scheme="..."]`
 * and `:root[data-platform="..."]` blocks where the namespacing prefix in the
 * source path (e.g. `scheme.light.*`, `platform-macos.*`) must NOT appear in
 * the generated variable name.
 */
export const scopedCssFormat: Format = {
  name: "css/variables-scoped",
  format: ({ dictionary, options }) => {
    const opts = options as {
      selector: string;
      stripPathSegments?: number;
      prefix?: string;
    };
    const selector = opts.selector;
    const strip = opts.stripPathSegments ?? 0;
    const prefix = opts.prefix ?? "nui";

    const lines = dictionary.allTokens.map((token) => {
      const segs = token.path.slice(strip);
      const name = `--${prefix}-${segs.join("-")}`;
      const value = (token as { $value?: unknown }).$value ?? token.value;
      return `  ${name}: ${value};`;
    });

    return `${selector} {\n${lines.join("\n")}\n}\n`;
  },
};
