---
status: completed
phase: foundation
depends-on: []
implements:
  - ../design/01-architecture.md
---

# 00 — Monorepo scaffold

## Goal

Bring up the polyglot monorepo: pnpm workspace skeleton, Rust workspace, package directories with `package.json` stubs, README, baseline `.gitignore`, license files, and the `@native-ui/*` namespace claimed.

After this task: the repo is checkout-and-`pnpm install`-able, `cargo check --workspace` succeeds (with empty crate), and the directory layout matches [01-architecture.md](../design/01-architecture.md) exactly.

## Steps

1. **Root files**
   - `package.json` (root, `private: true`, dev-deps only — `@changesets/cli`, `tsx`, `prettier-plugin-toml` as needed). `engines.node = ">=20"`. `engines.pnpm = ">=9"`.
   - `pnpm-workspace.yaml`:
     ```yaml
     packages:
       - "packages/*"
       - "examples/*"
     ```
   - `Cargo.toml` (workspace):
     ```toml
     [workspace]
     resolver = "2"
     members = ["crates/*"]

     [workspace.package]
     edition = "2021"
     rust-version = "1.78"
     license = "MIT OR Apache-2.0"
     repository = "https://github.com/<owner>/tauri-plugin-native-ui"
     ```
   - `rust-toolchain.toml` pinning channel `stable`.
   - `.gitignore` covering `node_modules`, `dist`, `target`, `.DS_Store`, `*.tsbuildinfo`, `.vite`, `.turbo`, `lost-pixel/current`, `.pnpm-store`, `__screenshots__/`.
   - `LICENSE-MIT` and `LICENSE-APACHE` (standard text).
   - `README.md` (placeholder; populated by [task 21](./21-release-pipeline.md)).

2. **Package skeletons**
   Create each package directory under `packages/` with a minimal `package.json`. All packages start at `version: 0.0.0`, `private: false`, ESM `"type": "module"`.

   - `packages/tokens/package.json` — name `@native-ui/tokens`, no deps yet.
   - `packages/tauri-bindings/package.json` — name `@native-ui/tauri`, peer dep `@tauri-apps/api ^2`.
   - `packages/icons/package.json` — name `@native-ui/icons`, peer deps `react ^18.3 || ^19`.
   - `packages/react/package.json` — name `@native-ui/react`, peer deps `react ^18.3 || ^19`, `react-dom ^18.3 || ^19`, `@tauri-apps/api ^2`.
   - `packages/core/package.json` — name `@native-ui/core` (empty in MVP; see [01-architecture.md § core](../design/01-architecture.md#packagescore)).

   Add a placeholder `src/index.ts` to each that exports a TODO comment so the package is buildable.

3. **Examples scaffold**
   - `examples/kitchen-sink-react/` — placeholder `package.json` (`private: true`, no `version`). Real Tauri scaffolding happens in [task 19](./19-kitchen-sink-example.md).

4. **Crate skeleton**
   - `crates/tauri-plugin-native-ui/` exists as a placeholder. Real scaffolding via Tauri CLI happens in [task 03](./03-rust-plugin-scaffold.md). For now, just `cargo init --lib --vcs none` so the workspace compiles. Add `links = "tauri-plugin-native-ui"` to `Cargo.toml` even at this stage.
   - Add `crates/tauri-plugin-native-ui/package.json` with `private: true`, `name: "@native-ui/_internal-rust-crate"`, `version: "0.0.0"` for the [polyglot version sync](../design/13-distribution.md#polyglot-version-sync).

5. **Docs / config dirs**
   - `docs/start/`, `docs/design/`, `docs/tasks/` — already populated.
   - `docs/site/` — empty for now (lazy-create in task 21).
   - `.changeset/` — `pnpm dlx @changesets/cli init`. Then edit `.changeset/config.json` per [13-distribution.md § Changesets](../design/13-distribution.md#changesets):
     ```jsonc
     {
       "$schema": "https://unpkg.com/@changesets/config@2.3.1/schema.json",
       "changelog": ["@changesets/changelog-github", { "repo": "<owner>/tauri-plugin-native-ui" }],
       "commit": false,
       "fixed": [],
       "linked": [["@native-ui/*"]],
       "access": "public",
       "baseBranch": "main",
       "updateInternalDependencies": "patch",
       "ignore": ["kitchen-sink-react"]
     }
     ```

6. **Initial commit hygiene**
   - `pnpm install` succeeds with the empty packages.
   - `cargo check --workspace` succeeds.
   - `pnpm changeset status` runs without error (no changesets yet).

## Acceptance criteria

- [ ] `pnpm install --frozen-lockfile` succeeds in a clean checkout (after `pnpm install` once locally to seed the lockfile).
- [ ] `cargo check --workspace` succeeds.
- [ ] Directory structure matches [01-architecture.md § Repo layout](../design/01-architecture.md#repo-layout) exactly except `dist/`, `target/`, `node_modules/`, and the docs site dir (lazy).
- [ ] `pnpm changeset status` runs without error.
- [ ] Every `package.json` declares `"type": "module"` (where applicable).
- [ ] Every `package.json` for a publishable package has correct `name`, `version: "0.0.0"`, `repository`, `license: "MIT"`, `publishConfig: { access: "public" }`.
- [ ] `Cargo.toml` includes `links = "tauri-plugin-native-ui"` on the plugin crate (mandatory for permissions; see [02-rust-plugin.md](../design/02-rust-plugin.md)).

## Out of scope

- Build configuration (TypeScript, Vite, Tailwind, Biome) — task 01.
- Vitest, Playwright, Lost Pixel — task 20.
- Docs site (Starlight) — task 21.
- Tauri plugin source code — task 03.
- Any actual functionality — every package is a placeholder.

## Notes

- Per saved guidance, this monorepo uses split packages (`@native-ui/tokens`, `@native-ui/tauri`, etc.). If a future iteration wants a unified `@native-ui/ui` package, that's a different choice; this scaffold matches the [design's recommendation](../design/01-architecture.md#dependency-graph-no-cycles).
- The `@native-ui/_internal-rust-crate` proxy `package.json` exists *only* so Changesets can manage the Rust crate's version. Never publish it.
