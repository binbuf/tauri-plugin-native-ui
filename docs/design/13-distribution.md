---
status: draft
---

# 13 — Distribution

## Versioning policy

- **Linked majors and minors** across `@native-ui/*` JS packages and the `tauri-plugin-native-ui` Rust crate.
- Patches drift independently per package — a Rust-only typo fix doesn't bump the JS packages.
- Major bump triggers: breaking IPC, permission name change, command name change, hook-return-shape change.
- Minor bump triggers: additive surface — new commands, new event topics, new hooks, new component props.
- Patch: bug fixes, internal refactors, doc fixes.

## Changesets

```jsonc
// .changeset/config.json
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

`linked: [["@native-ui/*"]]` keeps all JS packages on the same version. `ignore: ["kitchen-sink-react"]` excludes the example app from version bumps.

PR flow:

1. Author runs `pnpm changeset` and commits the markdown changeset.
2. On merge to `main`, `changesets/action@v1` opens (or updates) a "Version Packages" PR that bumps versions + writes changelogs.
3. Merging the Version PR triggers the publish workflow.

## Polyglot version sync

Rust and JS packages must share the same major/minor. Pattern (Luke Hsiao's polyglot-monorepo blog, validated by Tauri's own flow):

```
crates/tauri-plugin-native-ui/
├── Cargo.toml                         # Rust crate manifest
├── package.json                       # private: true proxy — Changesets-managed
└── src/...
```

The proxy `package.json`:

```json
{
  "name": "@native-ui/_internal-rust-crate",
  "version": "0.0.0",
  "private": true
}
```

After `changeset version` writes a new `version` to that proxy, a sync script rewrites `Cargo.toml`:

```ts
// scripts/sync-versions.ts
import fs from "node:fs";
import { parseTOML, stringifyTOML } from "smol-toml";

const proxy = JSON.parse(fs.readFileSync("crates/tauri-plugin-native-ui/package.json", "utf-8"));
const cargoPath = "crates/tauri-plugin-native-ui/Cargo.toml";
const cargo = parseTOML(fs.readFileSync(cargoPath, "utf-8"));
cargo.package.version = proxy.version;
fs.writeFileSync(cargoPath, stringifyTOML(cargo));
console.log(`synced Cargo.toml -> ${proxy.version}`);
```

Wired in via a `changeset:version` script in root `package.json`:

```json
{
  "scripts": {
    "changeset:version": "changeset version && tsx scripts/sync-versions.ts && pnpm install --lockfile-only"
  }
}
```

`changesets/action@v1` is configured to call `pnpm changeset:version` instead of the default.

## Publish pipeline

```yaml
# .github/workflows/release.yml (sketch)
on:
  push:
    branches: [main]

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: 'pnpm', registry-url: 'https://registry.npmjs.org' }
      - uses: dtolnay/rust-toolchain@stable

      - run: pnpm install --frozen-lockfile

      - name: Build all packages
        run: pnpm -r build

      - name: Publish JS via changesets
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

Order matters: JS first (so dependents can resolve `@native-ui/tauri@x.y.z`), then Rust. If `cargo publish` fails after JS published, the failure is a recoverable patch — the next run picks up.

## Docs site

**Starlight on Astro** is the canonical choice:

- Zero-JS-by-default (matches Tauri's docs ethos)
- Built-in Pagefind search (no infra)
- Best-in-class i18n
- Astro Content Collections + Zod schemas for typed frontmatter

```
docs/site/
├── astro.config.mjs
├── src/
│   ├── content/
│   │   ├── docs/
│   │   │   ├── index.mdx                # landing
│   │   │   ├── getting-started.mdx
│   │   │   ├── chrome/
│   │   │   │   ├── modes.mdx            # native vs custom contract
│   │   │   │   ├── titlebar.mdx
│   │   │   │   └── backdrop.mdx
│   │   │   ├── menu-and-tray.mdx
│   │   │   ├── theming.mdx
│   │   │   ├── icons.mdx
│   │   │   ├── components/...
│   │   │   ├── platform/...
│   │   │   ├── api/...                  # generated TypeDoc
│   │   │   └── recipes/...
│   ├── pages/                            # extra Astro pages
│   └── styles/
│       └── theme.css                     # imports @native-ui/tokens
└── package.json
```

The site runs locally (`pnpm --filter docs-site dev`) and deploys via Cloudflare Pages on merge to `main`.

API reference is generated from `tsc --emitDeclarationOnly` + TypeDoc. Rust API doc via `cargo doc` published to docs.rs (automatic on crates.io publish).

Skipped alternatives:
- **Nextra** — heavy, v3→v4 was a breaking migration.
- **Fumadocs** — single-maintainer risk.

## Distribution targets

### npm

- `@native-ui/tokens`
- `@native-ui/tauri`
- `@native-ui/icons`
- `@native-ui/react`
- `@native-ui/core` (v1.0+)
- (Eventually) `@native-ui/svelte`

All are `"type": "module"` ESM-first. CJS dual-build for tokens (consumed by Tailwind config) and tauri-bindings (consumed by build tools).

### crates.io

- `tauri-plugin-native-ui`

Categories: `gui`, `web-programming`, `os::macos-apis`, `os::windows-apis`. Keywords: `tauri`, `tauri-plugin`, `native`, `chrome`, `cross-platform`.

### docs.rs

Automatic on crates.io publish. Configure `[package.metadata.docs.rs]` in `Cargo.toml`:

```toml
[package.metadata.docs.rs]
all-features = true
default-target = "x86_64-pc-windows-msvc"   # so DWM/objc2 docs both render
targets = ["x86_64-apple-darwin", "x86_64-unknown-linux-gnu"]
```

### GitHub release notes

Generated automatically by `@changesets/changelog-github`. Each PR's changeset becomes a release note line.

### Blog / launch announcement

- Tauri Discord (#showcase channel) — for v0.1.0
- HN Show post — only at v1.0 (chrome + 15 components + Adwaita Linux)
- r/rust — for v0.1.0
- Tauri's own blog (request inclusion in monthly recap)

## Versioning lifecycle

| Stage             | Convention                                                                  |
|-------------------|-----------------------------------------------------------------------------|
| Pre-MVP           | `0.0.x` — internal, no public docs, breaking changes anytime                |
| MVP (v0.1.0+)     | `0.x.y` — Semver-ish but minor bumps may have small breaks; communicate     |
| v1.0.0            | First stable. Strict semver. Breaking changes require major.                 |
| v2.0.0+           | Breaking changes batched; deprecate one minor before removing.               |

## Issue triage

Tags:
- `area/chrome` `area/menu` `area/tray` `area/theme` `area/icons` `area/react` `area/rust` `area/docs`
- `os/macos` `os/windows` `os/linux`
- `kind/bug` `kind/feature` `kind/perf` `kind/a11y` `kind/docs`
- `priority/p0` `priority/p1` `priority/p2`
- `status/triaged` `status/in-progress` `status/blocked` `status/needs-info`

Initial triage SLA: 5 business days for P0/P1, 14 days otherwise.

## Co-maintainers

Per [14-risks.md § Risk 3](./14-risks.md#risk-3-solo-maintainer-burnout): recruit at least one co-maintainer **per platform** before v1.0. Specifically:

- One macOS-knowledgeable maintainer (objc2, AppKit, vibrancy)
- One Windows-knowledgeable maintainer (DWM, HWND, COM)
- One Linux-knowledgeable maintainer (GTK, ashpd, Adwaita)

Document on-call per-platform-major-release responsibilities. Set explicit support window: newest macOS, newest macOS−1; Win 11 22H2+, Win 10 22H2; GNOME 46+ Adwaita. Anything outside the window is "best-effort" and not a release blocker.

## Sponsorship and funding

Optional but encouraged:

- GitHub Sponsors profile
- OpenCollective
- Document corporate sponsorship policy: cash for visual-regression service (Argos / Lost Pixel cloud), Apple Developer Program ($99/yr for code-signing), Microsoft Partner ($99/yr for code-signing — only if shipping pre-built binaries, which we don't).

## Open questions

- Whether to dual-license MIT OR Apache-2.0 (de facto Rust ecosystem standard) or MIT-only (de facto JS ecosystem standard). Lean toward dual for the Rust crate, MIT for JS packages.
- Whether to ship signed Tauri builds for the kitchen-sink as part of release artifacts (so users can "try the demo without compiling"). Lean yes for v0.1.0, but only macOS DMG + Win MSIX initially.
- Whether to publish a "starter template" repo (`create-tauri-native-ui-app`). Yes, but not in MVP — at v0.2.
