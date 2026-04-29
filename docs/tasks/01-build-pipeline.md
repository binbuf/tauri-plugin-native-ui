---
status: complete
phase: foundation
depends-on: ["00"]
implements:
  - ../design/01-architecture.md
---

# 01 — Build pipeline & lint/format

## Goal

Stand up the JS-side build, type-check, lint, and format pipeline. After this task, every package can `pnpm build`, `pnpm typecheck`, and the workspace `pnpm biome check` runs clean.

## Steps

1. **TypeScript base config**
   `tsconfig.base.json` at the root:
   ```jsonc
   {
     "compilerOptions": {
       "target": "ES2022",
       "module": "ESNext",
       "moduleResolution": "Bundler",
       "lib": ["ES2022", "DOM", "DOM.Iterable"],
       "strict": true,
       "noUncheckedIndexedAccess": true,
       "noFallthroughCasesInSwitch": true,
       "skipLibCheck": true,
       "esModuleInterop": true,
       "isolatedModules": true,
       "verbatimModuleSyntax": true,
       "jsx": "react-jsx",
       "declaration": true,
       "declarationMap": true,
       "sourceMap": true
     }
   }
   ```

   Per-package `tsconfig.json` extends the base:
   ```jsonc
   {
     "extends": "../../tsconfig.base.json",
     "include": ["src"],
     "compilerOptions": { "outDir": "dist", "rootDir": "src" }
   }
   ```

2. **Vite library mode per package**
   Each package gets a `vite.config.ts`:
   ```ts
   import { defineConfig } from "vite";
   import { resolve } from "node:path";
   import dts from "vite-plugin-dts";

   export default defineConfig({
     plugins: [dts({ rollupTypes: true })],
     build: {
       sourcemap: true,
       lib: {
         entry: resolve(__dirname, "src/index.ts"),
         formats: ["es"],
         fileName: () => "index.js",
       },
       rollupOptions: {
         external: [
           "react", "react-dom", "react/jsx-runtime",
           /^@tauri-apps\//,
           /^@native-ui\//,
         ],
       },
     },
   });
   ```
   `@native-ui/tokens` deviates: it builds CSS via Style Dictionary, not Vite (see [task 02](./02-tokens-package.md)).

3. **Biome config**
   `biome.json` at root:
   ```json
   {
     "$schema": "https://biomejs.dev/schemas/1.9.4/schema.json",
     "files": { "ignore": ["dist", "target", "node_modules", ".vite", "lost-pixel"] },
     "organizeImports": { "enabled": true },
     "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2, "lineWidth": 100 },
     "linter": {
       "enabled": true,
       "rules": {
         "recommended": true,
         "complexity": { "noExcessiveCognitiveComplexity": "warn" },
         "style": { "useNodejsImportProtocol": "error" },
         "suspicious": { "noExplicitAny": "warn" }
       }
     },
     "javascript": { "formatter": { "quoteStyle": "double", "semicolons": "always" } }
   }
   ```

4. **Root scripts**
   `package.json` scripts:
   ```jsonc
   {
     "scripts": {
       "build": "pnpm -r build",
       "typecheck": "pnpm -r typecheck",
       "lint": "biome check .",
       "lint:fix": "biome check --write .",
       "format": "biome format --write .",
       "test": "vitest --run",
       "test:watch": "vitest",
       "changeset": "changeset",
       "changeset:version": "changeset version && tsx scripts/sync-versions.ts && pnpm install --lockfile-only"
     }
   }
   ```

   Per-package scripts:
   ```jsonc
   {
     "scripts": {
       "build": "vite build",
       "typecheck": "tsc --noEmit",
       "test": "vitest --run"
     }
   }
   ```

5. **Cargo lint hooks**
   Add `cargo-husky` (or just a `Makefile.toml` for `cargo-make`) to wire `cargo fmt --check` and `cargo clippy --workspace -- -D warnings` as pre-commit checks. Out of MVP if too heavy; document in `CONTRIBUTING.md` instead.

6. **Editor config**
   `.editorconfig` at root, `lf` line endings, UTF-8, 2-space indent for `.{ts,tsx,js,jsx,json,md,toml,yaml,yml}` and 4-space for `.rs`.

7. **CI placeholder**
   `.github/workflows/ci.yml` — minimal at this stage (build + typecheck + biome check + cargo check). Full matrix lands in [task 20](./20-test-pipeline.md).

## Acceptance criteria

- [ ] `pnpm install --frozen-lockfile` succeeds.
- [ ] `pnpm typecheck` passes for all packages.
- [ ] `pnpm build` produces `dist/index.js` and `dist/index.d.ts` for every TS package (skip tokens — see task 02).
- [ ] `pnpm lint` exits 0.
- [ ] `pnpm format --check` exits 0 (no diff).
- [ ] `cargo fmt --check` and `cargo clippy --workspace -- -D warnings` exit 0.
- [ ] `.editorconfig` and `biome.json` agree on indentation (2-space JS/TS, 4-space Rust).
- [ ] CI placeholder workflow at `.github/workflows/ci.yml` runs `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `cargo check --workspace` on `ubuntu-latest`.

## Out of scope

- Tailwind CSS — only the kitchen-sink consumes Tailwind ([task 19](./19-kitchen-sink-example.md)).
- Vitest workspace config and tests — [task 20](./20-test-pipeline.md).
- Three-OS matrix and Lost Pixel — [task 20](./20-test-pipeline.md).
- TypeDoc / API generation — [task 21](./21-release-pipeline.md).

## Notes

- Vite library mode produces ESM only (`formats: ["es"]`). CJS is added per-package only when a consumer (e.g., Tailwind config) needs it. Initially no package needs CJS.
- `vite-plugin-dts` with `rollupTypes: true` produces a single `index.d.ts`. Cleaner than `tsc`'s per-file output for library consumption.
- Biome 1.9.4 supports both ESLint-style rules and formatting; we don't need ESLint or Prettier here. Svelte v2.x will require ESLint + `eslint-plugin-svelte`; defer.
