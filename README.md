# tauri-plugin-native-ui

Native chrome, menus, tray, theming, and platform information for Tauri 2 apps.

> **Status:** pre-alpha scaffold. The polyglot monorepo (Rust crate + `@native-ui/*`
> TypeScript packages) is in active bring-up. This README is a placeholder; see
> [`docs/design/00-overview.md`](./docs/design/00-overview.md) for the project
> shape and [`docs/tasks/`](./docs/tasks/) for in-flight work.

## Workspace layout

- `crates/tauri-plugin-native-ui/` — the Rust Tauri plugin.
- `packages/tokens/` — `@native-ui/tokens`, design tokens (CSS + TS).
- `packages/tauri-bindings/` — `@native-ui/tauri`, `invoke()` wrappers.
- `packages/icons/` — `@native-ui/icons`, bundled icon registry.
- `packages/react/` — `@native-ui/react`, React adapter.
- `packages/core/` — `@native-ui/core`, reserved for v1.0 Zag.js machines.
- `examples/kitchen-sink-react/` — MVP demo Tauri app.

## Getting started

```bash
pnpm install
cargo check --workspace
```

The release pipeline, full README content, and docs site are populated by
[task 21](./docs/tasks/21-release-pipeline.md).

## License

Licensed under either of [MIT](./LICENSE-MIT) or
[Apache-2.0](./LICENSE-APACHE), at your option.
