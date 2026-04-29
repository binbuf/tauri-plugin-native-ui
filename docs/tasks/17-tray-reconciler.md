---
status: complete
phase: menu-tray
depends-on: ["15"]
implements:
  - ../design/07-menu-and-tray.md
---

# 17 — Declarative tray reconciler

## Goal

Implement `tray.applyDeclarative({ schema })` mirroring the menu reconciler pattern. After this task, consumers describe their tray icon + menu as data; the plugin maintains the live `tauri::tray::TrayIcon` with minimal mutations.

## Steps

1. **Models**
   `src/models.rs`:
   ```rust
   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct TraySchema {
       pub icon_name: Option<String>,
       pub icon_rgba: Option<TrayIconBitmap>,
       pub tooltip: Option<String>,
       pub menu: Option<MenuSchema>,
   }

   #[derive(Debug, Clone, Serialize, Deserialize)]
   #[serde(rename_all = "camelCase")]
   pub struct TrayIconBitmap {
       pub rgba: Vec<u8>,
       pub width: u32,
       pub height: u32,
   }
   ```

2. **Reconciler**
   `src/tray/reconciler.rs`:
   ```rust
   use tauri::tray::{TrayIcon, TrayIconBuilder};

   pub fn apply<R: tauri::Runtime>(app: &AppHandle<R>, schema: &TraySchema) -> Result<()> {
       let registry = app.state::<TrayRegistry>();
       let mut existing = registry.tray.lock().unwrap();
       match existing.as_ref() {
           None => {
               let tray = build_fresh(app, schema)?;
               *existing = Some(tray);
           }
           Some(tray) => mutate(app, tray, schema)?,
       }
       Ok(())
   }

   fn build_fresh<R: tauri::Runtime>(app: &AppHandle<R>, schema: &TraySchema) -> Result<TrayIcon<R>> {
       let mut builder = TrayIconBuilder::with_id("native-ui-tray");
       if let Some(name) = &schema.icon_name {
           let bitmap = crate::icons::resolve_tray_icon(name, current_platform())?;
           builder = builder.icon(bitmap);
       } else if let Some(bitmap) = &schema.icon_rgba {
           let img = tauri::image::Image::new_owned(bitmap.rgba.clone(), bitmap.width, bitmap.height);
           builder = builder.icon(img);
       }
       if let Some(tooltip) = &schema.tooltip {
           if !cfg!(target_os = "linux") { builder = builder.tooltip(tooltip); }
           // Linux quirk: tooltip largely unsupported. Silently skip on Linux.
       }
       if let Some(menu_schema) = &schema.menu {
           let menu = crate::menu::reconciler::build_menu(app, menu_schema)?;
           builder = builder.menu(&menu);
       }
       // Template image on macOS (single-color, alpha mask).
       #[cfg(target_os = "macos")]
       { builder = builder.icon_as_template(true); }
       let tray = builder.build(app)?;
       app.manage(TrayRegistry { tray: Mutex::new(Some(tray.clone())) });
       Ok(tray)
   }

   fn mutate<R: tauri::Runtime>(app: &AppHandle<R>, tray: &TrayIcon<R>, schema: &TraySchema) -> Result<()> {
       // Compare against the previous schema (we cache it on the registry).
       // Apply minimal mutations: tray.set_icon, tray.set_tooltip, tray.set_menu(reconcile).
       // For menu: use crate::menu::reconciler against tray.menu().
       todo!()
   }
   ```

3. **Tray menu reconciliation**
   The tray's menu reuses the [task 15](./15-menu-reconciler.md) reconciler's diff algorithm. Refactor `menu::reconciler::diff_and_mutate` to accept a target `&Menu` so it can be applied to either the app menu or the tray menu.

   Linux quirk per [05-platform-linux.md § system tray](../design/05-platform-linux.md#system-tray): the tray menu cannot be removed once set, only mutated. The reconciler always mutates, never recreates.

4. **Tray event forwarding**
   `desktop::init`:
   ```rust
   tray.on_menu_event(move |app, event| {
       app.emit("native-ui://tray-action", &json!({ "id": event.id().0 })).ok();
   });
   ```

5. **Tauri command**
   ```rust
   #[tauri::command]
   pub async fn tray_apply_declarative<R: Runtime>(
       app: AppHandle<R>,
       schema: TraySchema,
   ) -> Result<()> {
       tray::apply(&app, &schema)?;
       Ok(())
   }
   ```

6. **Permissions**
   `permissions/tray.toml`:
   ```toml
   [[permission]]
   identifier = "allow-tray-readonly"
   description = "Listen to native-ui://tray-action events. No mutation."
   commands.allow = []

   [[permission]]
   identifier = "allow-tray-mutate"
   description = "Mutate the tray icon and menu via tray_apply_declarative."
   commands.allow = ["tray_apply_declarative"]
   ```

7. **JS binding**
   `packages/tauri-bindings/src/tray.ts`:
   ```ts
   export function trayApplyDeclarative(schema: TraySchema): Promise<void> {
     return invoke<void>("plugin:native-ui|tray_apply_declarative", { schema });
   }
   export function onTrayAction(handler: (e: Event<{ id: string }>) => void) {
     return listen("native-ui://tray-action", handler);
   }
   ```

8. **React hook**
   `packages/react/src/hooks/use-tray.ts`:
   ```tsx
   export function useTray(schema: TraySchema | null) {
     useEffect(() => {
       if (!schema) return;
       trayApplyDeclarative(schema).catch(console.error);
     }, [JSON.stringify(schema)]);
   }
   ```

9. **Tests**
   - Rust unit tests for the diff algorithm with synthetic schemas.
   - Integration test (manual): show tray icon, change `iconName`, verify icon updates without a flicker (mutation, not recreate).
   - Integration test (manual on Linux): tray menu mutation works; tooltip silently no-ops.

## Acceptance criteria

- [ ] `tray_apply_declarative` creates the tray icon on first call.
- [ ] Subsequent calls with changed `iconName` mutate the icon (no flicker).
- [ ] Subsequent calls with changed `tooltip` mutate the tooltip (Win/Mac only; Linux silently skipped).
- [ ] Subsequent calls with changed `menu` apply the menu diff (no full recreate).
- [ ] `native-ui://tray-action` fires on tray menu item invocation.
- [ ] On macOS, the tray icon is set as a template image (single-color, dark/light tray adaptable).
- [ ] On Win 10/11, the tray icon meets the 16×16 minimum size.
- [ ] `permissions/tray.toml` defines both `allow-tray-readonly` and `allow-tray-mutate`.

## Out of scope

- Linux indicator-protocol selection (`libayatana-appindicator` vs `libappindicator3`) — handled by Tauri itself; we don't choose.
- Per-tray-icon custom hotkeys — out of MVP.
- Multiple tray icons per app — out of MVP (we create exactly one with id `"native-ui-tray"`).

## Notes

- Tauri's `TrayIcon` type is a clone-able handle, similar to `WebviewWindow`. We can stash it in a `Mutex` inside `tauri::Manager::manage()`.
- Linux tooltip-omission is silent (logged at `tracing::debug!` level). Document in the schema TS type's `tooltip` JSDoc that it's best-effort on Linux.
- For `iconName` resolution, defer to [task 18](./18-icons-package.md)'s tray-bitmap subset. Until task 18 lands, only `iconRgba` is supported and `iconName` returns `PluginError::Unsupported`.
