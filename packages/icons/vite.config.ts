import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import dts from "vite-plugin-dts";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

// Copy the chrome sprite + base styles into `dist/` alongside the JS
// bundles so the package.json export map can point at `dist/sprite/...`
// once dist exists. The acceptance criterion in
// `docs/tasks/18-icons-package.md` calls out `dist/sprite/chrome.svg`
// explicitly.
function copyAssets(): Plugin {
  return {
    name: "native-ui-icons-copy-assets",
    closeBundle() {
      const distSpriteDir = resolve(__dirname, "dist", "sprite");
      mkdirSync(distSpriteDir, { recursive: true });
      copyFileSync(
        resolve(__dirname, "src", "sprite", "chrome.svg"),
        resolve(distSpriteDir, "chrome.svg"),
      );
      copyFileSync(
        resolve(__dirname, "src", "styles.css"),
        resolve(__dirname, "dist", "styles.css"),
      );
    },
  };
}

// Dual entry: the platform-agnostic resolver bundle (`.`) and the React
// adapter (`./react`). Both ESM-only — every consumer is a modern Tauri
// webview.
export default defineConfig({
  plugins: [dts({ rollupTypes: false, include: ["src"] }), copyAssets()],
  esbuild: {
    jsx: "automatic",
  },
  build: {
    sourcemap: true,
    lib: {
      entry: {
        index: resolve(__dirname, "src/index.ts"),
        "react/index": resolve(__dirname, "src/react/index.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: {
      external: [
        /^@native-ui\//,
        "react",
        "react-dom",
        /^react\//,
        /^react-dom\//,
        "react/jsx-runtime",
        // Peer deps — referenced by *string identifier* in the registry but
        // never imported here. Listed for safety in case a future build
        // step tree-shakes them in.
        "lucide-react",
        /^lucide-react\//,
        "@phosphor-icons/react",
        /^@phosphor-icons\//,
        "@fluentui/svg-icons",
        /^@fluentui\//,
      ],
    },
  },
});
