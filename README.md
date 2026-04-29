# tauri-plugin-native-ui

OS-flavored shadcn for Tauri 2: native window chrome (titlebar, traffic
lights, vibrancy, declarative menus and tray) plus a tokens-driven design
system with a React 18.3+/19 adapter.

## Status

`v0.x` — chrome-only MVP. macOS + Windows full; Linux Adwaita scaffolded.
See [`docs/design/05-platform-linux.md`](docs/design/05-platform-linux.md)
for the Linux roadmap. v0.x does **not** strictly follow semver: minor
bumps may include small breaking changes; check the changelog before
upgrading.

## Quick start

### Native chrome (default)

```bash
pnpm add @native-ui/react @native-ui/tauri @native-ui/tokens
cargo add tauri-plugin-native-ui
```

In `src-tauri/src/lib.rs`:

```rust
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_native_ui::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

In your React entry:

```tsx
import { bootstrap } from "@native-ui/react";
import "@native-ui/tokens/css";

await bootstrap();
```

### Custom chrome (opt-in)

When you need a frameless window with shadcn-style chrome rendered in
HTML — set `decorations: false` in `tauri.conf.json` and use the
custom-chrome components:

```tsx
import { Titlebar, MenuBar, TrafficLights } from "@native-ui/react/chrome";
```

See [`docs/design/00-overview.md § Two chrome modes`](docs/design/00-overview.md)
for the full recipe and platform notes.

## Workspace layout

- `crates/tauri-plugin-native-ui/` — the Rust Tauri plugin.
- `packages/tokens/` — `@native-ui/tokens`, design tokens (CSS + TS).
- `packages/tauri-bindings/` — `@native-ui/tauri`, `invoke()` wrappers.
- `packages/icons/` — `@native-ui/icons`, bundled icon registry.
- `packages/react/` — `@native-ui/react`, React adapter.
- `packages/core/` — `@native-ui/core`, reserved for v1.0 Zag.js machines.
- `examples/kitchen-sink-react/` — MVP demo Tauri app.
- `docs/site/` — Starlight documentation site.

## Documentation

The canonical reference lives at
[https://tauri-plugin-native-ui.dev](https://tauri-plugin-native-ui.dev).
The design notes that drove the implementation are in
[`docs/design/`](./docs/design/) and the in-tree task plans are in
[`docs/tasks/`](./docs/tasks/).

## Releases

The repo uses [Changesets](https://github.com/changesets/changesets) for
JS releases. The Rust crate is version-locked to the JS packages via
`scripts/sync-versions.ts`; merging the auto-generated "Version Packages"
PR triggers `pnpm changeset publish` (npm) followed by
`cargo publish -p tauri-plugin-native-ui` (crates.io). See
[`docs/tasks/21-release-pipeline.md`](./docs/tasks/21-release-pipeline.md)
for the full pipeline.

GitHub release tags follow these conventions:

- `@native-ui/<pkg>@<version>` for each JS package (created by
  Changesets).
- `tauri-plugin-native-ui@v<version>` for the Rust crate (created by
  the release workflow's post-publish step).

## License

Licensed under either of [MIT](./LICENSE-MIT) or
[Apache-2.0](./LICENSE-APACHE), at your option.

Bundled and referenced third-party assets are listed in
[`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md). In particular,
this project does **not** bundle Apple SF Pro / SF Symbols or Microsoft
Segoe UI Variable / Segoe Fluent Icons — both are referenced by the
runtime icon resolver but are loaded from the host OS only.

### Example assets

The kitchen-sink demo (`examples/kitchen-sink-react/`) ships a sink icon
used as both the application icon and the system-tray demo icon. The
icon is sourced from Flaticon under the Flaticon Free License (free for
personal and commercial use with attribution) and is **not** distributed
with any `@native-ui/*` npm package or the `tauri-plugin-native-ui`
crate.

- Sink icon — <https://www.flaticon.com/free-icon/sink_3821822>
