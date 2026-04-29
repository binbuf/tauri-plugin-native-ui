---
status: complete
phase: release
depends-on: ["20"]
implements:
  - ../design/13-distribution.md
  - ../design/14-risks.md
---

# 21 — Release pipeline: Changesets, polyglot sync, Starlight docs

## Goal

Wire up the publish pipeline: Changesets-linked across `@native-ui/*`, polyglot version sync to `Cargo.toml`, GitHub Actions release workflow, Starlight docs site, and the legal/licensing surface (`LICENSE`, `THIRD_PARTY_LICENSES.md`, license headers). After this task, a merged Changesets PR publishes `@native-ui/*@x.y.z` to npm and `tauri-plugin-native-ui = x.y.z` to crates.io atomically.

## Steps

1. **Changesets config**
   Already initialized in [task 00](./00-monorepo-scaffold.md). Confirm `linked: [["@native-ui/*"]]` in `.changeset/config.json`.

2. **Polyglot version sync**
   `scripts/sync-versions.ts`:
   ```ts
   import fs from "node:fs";
   import { parse, stringify } from "smol-toml";

   const proxy = JSON.parse(fs.readFileSync("crates/tauri-plugin-native-ui/package.json", "utf-8"));
   const cargoPath = "crates/tauri-plugin-native-ui/Cargo.toml";
   const cargo: any = parse(fs.readFileSync(cargoPath, "utf-8"));
   if (cargo.package.version === proxy.version) {
     console.log(`Cargo.toml already at ${proxy.version}`);
     process.exit(0);
   }
   cargo.package.version = proxy.version;
   fs.writeFileSync(cargoPath, stringify(cargo));
   console.log(`Synced Cargo.toml -> ${proxy.version}`);
   ```

   Wire in `package.json`:
   ```json
   {
     "scripts": {
       "changeset:version": "changeset version && tsx scripts/sync-versions.ts && pnpm install --lockfile-only"
     }
   }
   ```

3. **Release workflow**
   `.github/workflows/release.yml`:
   ```yaml
   name: Release

   on:
     push:
       branches: [main]

   concurrency:
     group: release
     cancel-in-progress: false

   jobs:
     release:
       runs-on: ubuntu-latest
       permissions:
         contents: write
         pull-requests: write
       steps:
         - uses: actions/checkout@v4
         - uses: pnpm/action-setup@v3
           with: { version: 9 }
         - uses: actions/setup-node@v4
           with:
             node-version: 20
             cache: 'pnpm'
             registry-url: 'https://registry.npmjs.org'
         - uses: dtolnay/rust-toolchain@stable
         - uses: Swatinem/rust-cache@v2

         - run: pnpm install --frozen-lockfile

         - name: Build all packages
           run: pnpm -r build

         - name: Create release PR or publish
           id: changesets
           uses: changesets/action@v1
           with:
             publish: pnpm changeset publish
             version: pnpm changeset:version
           env:
             NPM_TOKEN: ${{ secrets.NPM_TOKEN }}
             GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

         - name: Publish Rust crate
           if: steps.changesets.outputs.published == 'true'
           run: cargo publish -p tauri-plugin-native-ui --token $CARGO_REGISTRY_TOKEN
           env:
             CARGO_REGISTRY_TOKEN: ${{ secrets.CARGO_REGISTRY_TOKEN }}
   ```

4. **README**
   `README.md` at root:
   ```markdown
   # tauri-plugin-native-ui

   OS-flavored shadcn for Tauri 2: native window chrome (titlebar, traffic lights, vibrancy, declarative menus and tray) plus a tokens-driven design system with React 18.3+/19 adapter.

   ## Status

   `v0.x` — chrome-only MVP. macOS + Windows full; Linux Adwaita scaffolded (see [docs/design/05-platform-linux.md](docs/design/05-platform-linux.md)).

   ## Quick start

   ### Native chrome (default)

   ```bash
   pnpm add @native-ui/react @native-ui/tauri @native-ui/tokens
   cargo add tauri-plugin-native-ui
   ```

   ### Custom chrome (opt-in)

   …recipe…

   ## Documentation

   See [docs/](./docs/).
   ```

   Briefer than verbose; the docs site is the canonical reference.

5. **`THIRD_PARTY_LICENSES.md`**
   At root, lists every dep's license:
   - Lucide (ISC) — included
   - Fluent UI System Icons (MIT, microsoft/fluentui-system-icons) — included
   - Phosphor Icons (MIT) — included
   - Inter Variable (OFL 1.1) — included if bundled
   - Cantarell (OFL 1.1) — included if bundled
   - Adwaita symbolic icons (LGPL-3 OR CC-BY-SA-3) — included if `adwaita-icons` feature is enabled

   And explicit non-inclusion notices:
   - **SF Pro / SF Symbols** — verbatim Apple SF Font License clause: *"You may not embed the Apple Font in any software programs or other products."* and SF Symbols license: *"You may not use SF Symbols — or glyphs that are substantially or confusingly similar — in your app icons, logos."*
   - **Segoe UI Variable / Segoe Fluent Icons** — verbatim Microsoft Segoe EULA: *"This license does not grant you the right to distribute or sublicense all or part of the Software to any third party."*

6. **License headers**
   Every Rust file: SPDX header at the top:
   ```rust
   // SPDX-License-Identifier: MIT OR Apache-2.0
   ```
   Every TS file: SPDX header (Biome can lint for this with a custom rule, or use a simple pre-commit script).

7. **Pre-commit hooks**
   `lint-staged` + `husky` (or simple Git hooks):
   - Reject commits with files matching `SF*.svg`, `Segoe*.svg`, `*sf-symbol*`, `*segoe-fluent*` (per [Risk 7](../design/14-risks.md#risk-7--icon-licensing-accidentally-violated)).
   - Run `biome format --write` on staged JS/TS files.
   - Run `cargo fmt` on staged Rust files.

8. **Starlight docs site**
   `docs/site/`:
   ```bash
   cd docs
   pnpm create astro@latest site -- --template starlight --typescript strict --no-git
   ```

   Configure `astro.config.mjs`:
   ```js
   import { defineConfig } from "astro/config";
   import starlight from "@astrojs/starlight";

   export default defineConfig({
     site: "https://tauri-plugin-native-ui.dev",
     integrations: [
       starlight({
         title: "tauri-plugin-native-ui",
         social: { github: "https://github.com/<owner>/tauri-plugin-native-ui" },
         sidebar: [
           { label: "Getting started", items: ["start/install", "start/quick-start"] },
           { label: "Chrome", items: ["chrome/modes", "chrome/titlebar", "chrome/backdrop"] },
           { label: "Menu & tray", items: ["menu-and-tray/menu", "menu-and-tray/tray"] },
           { label: "Theming", items: ["theming/tokens", "theming/subscriptions", "theming/platform-skins"] },
           { label: "Icons", items: ["icons/registry", "icons/runtime-resolution"] },
           { label: "Platform notes", items: ["platform/macos", "platform/windows", "platform/linux"] },
           { label: "API reference", autogenerate: { directory: "api" } },
           { label: "Recipes", autogenerate: { directory: "recipes" } },
         ],
       }),
     ],
   });
   ```

   Content seeded from existing `docs/design/` files — port them as `.mdx` with light editorial polish. Do NOT auto-generate from design docs (the site needs end-user prose, not internal architecture detail).

   Add `pnpm --filter docs-site dev` to root scripts.

9. **API reference**
   - JS: TypeDoc against `packages/*/src/index.ts` → `docs/site/src/content/docs/api/`.
   - Rust: `cargo doc` published to docs.rs (automatic on crates.io publish).

10. **Cloudflare Pages deploy**
    Add `wrangler.toml` or use the Pages GitHub integration. Build command: `pnpm --filter docs-site build`. Output dir: `docs/site/dist/`. Deploy on push to `main`.

11. **First changeset**
    Create the initial `0.1.0` release changeset:
    ```
    ---
    "@native-ui/tokens": minor
    "@native-ui/tauri": minor
    "@native-ui/icons": minor
    "@native-ui/react": minor
    "@native-ui/_internal-rust-crate": minor
    ---

    Initial v0.1.0 release: chrome-only MVP for macOS + Windows.
    See docs/design/00-overview.md for the full scope.
    ```

12. **Tag conventions**
    GitHub release tags: `@native-ui/react@0.1.0`, `tauri-plugin-native-ui@v0.1.0`. Changesets generates the JS tags; the polyglot sync script + a small `bash` post-publish step generates the Rust tag.

## Acceptance criteria

- [ ] `pnpm changeset` records a changeset; `pnpm changeset:version` bumps versions and syncs `Cargo.toml`.
- [ ] On merge to `main`, `changesets/action@v1` opens (or updates) a "Version Packages" PR.
- [ ] Merging the Version Packages PR triggers `pnpm changeset publish` (npm) followed by `cargo publish` (crates.io).
- [ ] `THIRD_PARTY_LICENSES.md` includes verbatim quotes from SF Font License, SF Symbols license, and Segoe EULA.
- [ ] Pre-commit hook rejects committing `SF*.svg`, `Segoe*.svg`.
- [ ] `pnpm --filter docs-site dev` runs Starlight; `pnpm --filter docs-site build` produces a static site.
- [ ] Cloudflare Pages deploy is configured and `https://tauri-plugin-native-ui.dev` (or chosen domain) serves the docs.
- [ ] `docs.rs/tauri-plugin-native-ui` page renders correctly (verify after first publish).
- [ ] Initial changeset for v0.1.0 exists in `.changeset/`.

## Out of scope

- Sponsorship setup (GitHub Sponsors, OpenCollective) — encouraged but optional, see [13-distribution.md § Sponsorship](../design/13-distribution.md#sponsorship-and-funding).
- A "starter template" repo (`create-tauri-native-ui-app`) — v0.2 scope.
- Apple notarization workflow for the kitchen-sink demo binary — out of MVP unless we decide to ship pre-built demos.
- Co-maintainer recruitment — see [Risk 3](../design/14-risks.md#risk-3--solo-maintainer-burnout); ongoing concern beyond MVP.

## Notes

- Per [13-distribution.md § Versioning](../design/13-distribution.md#versioning-policy): v0.x doesn't strictly follow semver — minor bumps may have small breaks. Communicate in the changelog.
- After v0.1.0, monitor:
  - npm download counts on `@native-ui/*`.
  - crates.io downloads.
  - GitHub stars and issue volume.
  - Forum / Discord mentions.
- Per [Risk 9](../design/14-risks.md#risk-9--tauri-core-absorbs-your-features): if Tauri core absorbs traffic-light positioning or Snap Layouts in 2.7+, plan a v0.2 that consumes the new API and deprecates the duplicated path. Keep the JS surface stable.
