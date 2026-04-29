---
status: complete
phase: rust-plugin
depends-on: ["00"]
implements:
  - ../design/02-rust-plugin.md
---

# 03 — Rust plugin scaffold

## Goal

Scaffold the `tauri-plugin-native-ui` crate to the shape in [02-rust-plugin.md](../design/02-rust-plugin.md): builder, modules, baseline permissions, error type, models. After this task, the plugin compiles, exports `init()`, has `permissions/default.toml` and `build.rs`, and can be added to a host Tauri app (it just exposes no commands yet).

## Steps

1. **Scaffold via Tauri CLI**
   ```bash
   cd crates
   npx @tauri-apps/cli plugin new native-ui --no-api
   ```
   This creates `crates/native-ui/` (we rename to `tauri-plugin-native-ui` for consistency with the published name). Move/rename:
   ```bash
   mv native-ui tauri-plugin-native-ui
   ```
   Edit `Cargo.toml` to set:
   ```toml
   [package]
   name = "tauri-plugin-native-ui"
   ...
   links = "tauri-plugin-native-ui"
   ```

2. **Discard auto-generated `guest-js/`**
   The CLI generates a single `guest-js/index.ts` — delete it. JS bindings live in `packages/tauri-bindings/` ([task 07](./07-tauri-bindings-package.md)).

3. **Module layout**
   `src/lib.rs`:
   ```rust
   mod commands;
   mod desktop;
   mod error;
   mod models;
   mod platform;

   pub use error::{PluginError, Result};
   pub use models::*;

   use tauri::{
     plugin::{Builder as TauriPluginBuilder, TauriPlugin},
     Runtime,
   };

   pub struct Builder {
       safe_mode: bool,
   }

   impl Builder {
       pub fn new() -> Self { Self { safe_mode: cfg!(not(feature = "macos-private-api")) } }

       pub fn safe_mode(mut self, enabled: bool) -> Self { self.safe_mode = enabled; self }

       pub fn build<R: Runtime>(self) -> TauriPlugin<R> {
           TauriPluginBuilder::new("native-ui")
               .invoke_handler(tauri::generate_handler![
                   // Commands populated in tasks 04+
               ])
               .setup(move |app, _api| desktop::init(app, self.safe_mode))
               .build()
       }
   }

   pub fn init<R: Runtime>() -> TauriPlugin<R> { Builder::new().build() }
   ```

4. **Error type**
   `src/error.rs` exactly per [02-rust-plugin.md § Errors](../design/02-rust-plugin.md#errors):
   ```rust
   use serde::{Serialize, Serializer};

   #[derive(Debug, thiserror::Error)]
   pub enum PluginError {
       #[error("window {0:?} not found")]
       WindowNotFound(String),
       #[error("operation not supported on this platform: {0}")]
       Unsupported(&'static str),
       #[error("invalid argument: {0}")]
       InvalidArgument(String),
       #[error("platform call failed: {0}")]
       Platform(String),
       #[error("private API required but disabled")]
       PrivateApiRequired,
       #[error(transparent)]
       Tauri(#[from] tauri::Error),
       #[error(transparent)]
       Serde(#[from] serde_json::Error),
   }

   impl Serialize for PluginError {
       fn serialize<S: Serializer>(&self, ser: S) -> Result<S::Ok, S::Error> {
           ser.serialize_str(&self.to_string())
       }
   }

   pub type Result<T> = std::result::Result<T, PluginError>;
   ```

5. **Models stub**
   `src/models.rs` defines the empty type space. Concrete models added per task:
   ```rust
   use serde::{Deserialize, Serialize};

   // Populated in subsequent tasks.
   #[derive(Debug, Clone, Serialize, Deserialize)]
   pub struct PlaceholderModel;
   ```

6. **Commands module**
   `src/commands.rs` — empty `mod` with a comment listing future commands.

7. **Desktop module**
   `src/desktop.rs`:
   ```rust
   use tauri::{AppHandle, Runtime};

   pub fn init<R: Runtime>(_app: &AppHandle<R>, _safe_mode: bool) -> Result<(), Box<dyn std::error::Error>> {
       // Populated in tasks 04+.
       Ok(())
   }
   ```

8. **Platform module**
   `src/platform/mod.rs`:
   ```rust
   #[cfg(target_os = "macos")]   pub mod macos;
   #[cfg(target_os = "windows")] pub mod windows;
   #[cfg(target_os = "linux")]   pub mod linux;
   ```
   Each platform file is empty (`pub fn init() {}`) at this stage.

9. **`build.rs`**
   ```rust
   const COMMANDS: &[&str] = &[
       // Populated in subsequent tasks.
   ];

   fn main() {
       tauri_plugin::Builder::new(COMMANDS).build();
   }
   ```

10. **Permissions baseline**
    `permissions/default.toml`:
    ```toml
    "$schema" = "schemas/schema.json"

    [default]
    description = """
    Default permission set for tauri-plugin-native-ui: read-only platform/theme info.
    See https://github.com/<owner>/tauri-plugin-native-ui/blob/main/docs/design/02-rust-plugin.md#permissions
    for the full permission catalog.
    """
    permissions = []
    ```
    The `permissions` array is filled by tasks that add commands. `chrome.toml`, `menu.toml`, `tray.toml` are stubbed empty.

11. **Cargo.toml dependencies**
    Per [02-rust-plugin.md § Crate structure](../design/02-rust-plugin.md#crate-structure):
    ```toml
    [package]
    name = "tauri-plugin-native-ui"
    version = "0.0.0"
    edition.workspace = true
    rust-version.workspace = true
    license.workspace = true
    repository.workspace = true
    links = "tauri-plugin-native-ui"

    [features]
    default = []
    macos-private-api = ["tauri/macos-private-api"]

    [dependencies]
    tauri = { version = "2", features = [] }
    serde = { version = "1", features = ["derive"] }
    serde_json = "1"
    thiserror = "1"
    tracing = "0.1"

    [target.'cfg(target_os = "macos")'.dependencies]
    objc2 = "0.6"
    objc2-foundation = "0.3"
    objc2-app-kit = "0.3.2"
    block2 = "0.6"
    window-vibrancy = "0.6"

    [target.'cfg(target_os = "windows")'.dependencies]
    windows = { version = "0.58", features = [
      "Win32_Foundation",
      "Win32_Graphics_Dwm",
      "Win32_Graphics_Gdi",
      "Win32_UI_Controls",
      "Win32_UI_HiDpi",
      "Win32_UI_WindowsAndMessaging",
      "UI_ViewManagement",
    ] }
    window-vibrancy = "0.6"

    [target.'cfg(target_os = "linux")'.dependencies]
    ashpd = "0.10"
    zbus = "5"

    [build-dependencies]
    tauri-plugin = { version = "2", features = ["build"] }
    ```

12. **Smoke test**
    Add `examples/smoke/` (Rust example crate inside `crates/tauri-plugin-native-ui/examples/`) that consumes `init()` and runs an empty Tauri window. Confirm `cargo run --example smoke` opens a window without errors. Optional in MVP — the kitchen-sink (task 19) is the canonical end-to-end check.

## Acceptance criteria

- [ ] `cargo check --workspace` succeeds on macOS, Windows, and Linux.
- [ ] `cargo clippy --workspace -- -D warnings` succeeds.
- [ ] `cargo doc --no-deps` succeeds.
- [ ] `links = "tauri-plugin-native-ui"` is set in `Cargo.toml`.
- [ ] `build.rs` calls `tauri_plugin::Builder::new(COMMANDS).build()`.
- [ ] `permissions/default.toml` exists with `[default]` block.
- [ ] `permissions/chrome.toml`, `permissions/menu.toml`, `permissions/tray.toml` exist as empty stubs.
- [ ] Plugin can be added to a host Tauri app (`.plugin(tauri_plugin_native_ui::init())`) without runtime panics.
- [ ] The auto-generated `guest-js/` directory does not exist.

## Out of scope

- Any actual command implementations — they ship in tasks 04 onward.
- Tauri integration tests — task 20.

## Notes

- Tauri's `plugin new` CLI is the canonical scaffolder. We don't write our own.
- The `macos-private-api` Cargo feature is forwarded to `tauri`. Consumers who want vibrancy must enable both this feature on the plugin AND set `macOSPrivateApi: true` in their `tauri.conf.json`. See [03-platform-macos.md § App Store eligibility](../design/03-platform-macos.md#app-store-eligibility-and-safe-mode).
- `tracing` is used over `log` because Tauri 2 itself uses `tracing`.
