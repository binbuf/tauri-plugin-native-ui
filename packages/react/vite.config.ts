import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [dts({ rollupTypes: true, include: ["src"] })],
  esbuild: {
    jsx: "automatic",
  },
  build: {
    sourcemap: true,
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "index.js",
    },
    rollupOptions: {
      external: [
        /^@tauri-apps\//,
        /^@native-ui\//,
        "react",
        "react-dom",
        /^react\//,
        /^react-dom\//,
        "react/jsx-runtime",
      ],
    },
  },
});
