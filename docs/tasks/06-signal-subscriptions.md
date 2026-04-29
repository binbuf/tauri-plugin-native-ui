---
status: complete
phase: rust-plugin
depends-on: ["05"]
implements:
  - ../design/02-rust-plugin.md
  - ../design/03-platform-macos.md
  - ../design/04-platform-windows.md
  - ../design/05-platform-linux.md
  - ../design/08-theming.md
---

# 06 — System signal subscriptions

## Goal

Wire up live subscriptions for theme, accent, contrast, and reduced-motion changes. The Rust side fires `native-ui://theme-changed`, `native-ui://accent-changed`, `native-ui://contrast-changed`, `native-ui://reduced-motion-changed` on the app event bus. Also: inject the initial signal values via `WebviewWindowBuilder::initialization_script` to avoid a flash of wrong theme at boot.

## Steps

1. **Subscription manager**
   `src/desktop.rs` initializes per-platform subscribers in `init`. Each subscriber owns a long-lived task or observer that re-emits Tauri events.

   ```rust
   pub fn init<R: Runtime>(app: &AppHandle<R>, _safe_mode: bool) -> Result<(), Box<dyn std::error::Error>> {
       platform::subscribe(app.clone())?;
       Ok(())
   }
   ```

2. **macOS subscriptions**
   `src/platform/macos.rs`:
   ```rust
   pub fn subscribe<R: Runtime>(app: AppHandle<R>) -> Result<()> {
       app.run_on_main_thread(move || {
           // Subscribe NSDistributedNotificationCenter for accent and color changes.
           // Subscribe NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification.
           // Use objc2::define_class! to make an observer class with a single
           //   #[unsafe(method(handle:))] selector that reads the current snapshot
           //   and emits the appropriate Tauri event.
       })?;
       Ok(())
   }
   ```

   Specific notification names:
   - `AppleInterfaceThemeChangedNotification` (NSDistributedNotificationCenter) → re-read scheme, emit `native-ui://theme-changed`.
   - `NSSystemColorsDidChangeNotification` → re-read accent, emit `native-ui://accent-changed`.
   - `NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification` (NSWorkspace.notificationCenter) → re-read contrast and reduced-motion, emit both events if changed.

   The observer holds a `Weak<AppHandle<R>>` to avoid retain cycles.

3. **Windows subscriptions**
   - `UISettings::ColorValuesChanged` event for accent and theme (background luminance changes too).
   - `WM_SETTINGCHANGE` window message for contrast and reduced motion. Subclass the main HWND (we'll do this anyway in [task 14](./14-windows-snap-layouts.md), so for now hook a top-level message-only window or use a dedicated message hook).

   For MVP, listen to `WM_SETTINGCHANGE` via Tauri's existing wndproc rather than installing a fresh subclass. Tauri exposes `Window::add_message_listener` (if available) or we use the platform's `with_webview_handle`.

   ```rust
   pub fn subscribe<R: Runtime>(app: AppHandle<R>) -> Result<()> {
       // Spawn a Tokio task that holds a UISettings handle and registers
       // a TypedEventHandler for ColorValuesChanged. On fire, re-read snapshot
       // and emit deltas as Tauri events.
       Ok(())
   }
   ```

4. **Linux subscriptions**
   Use `ashpd::desktop::settings::Settings::receive_setting_changed()`:
   ```rust
   pub async fn subscribe<R: Runtime>(app: AppHandle<R>) -> Result<()> {
       let settings = ashpd::desktop::settings::Settings::new().await?;
       let stream = settings.receive_setting_changed().await?;
       tokio::spawn(async move {
           pin_mut!(stream);
           while let Some(event) = stream.next().await {
               match (event.namespace(), event.key()) {
                   ("org.freedesktop.appearance", "color-scheme") => emit_theme(&app),
                   ("org.freedesktop.appearance", "accent-color")  => emit_accent(&app),
                   ("org.freedesktop.appearance", "contrast")      => emit_contrast(&app),
                   _ => {}
               }
           }
       });
       Ok(())
   }
   ```

5. **`theme_subscribe` command**
   The TS adapter calls this on `bootstrap()` to ensure the platform subscriber is running for the current window. The command is idempotent — calling it multiple times wires up listeners only once per OS subscription.
   ```rust
   #[tauri::command]
   pub async fn theme_subscribe<R: Runtime>(app: AppHandle<R>) -> Result<()> {
       // Subscriptions are already running from desktop::init().
       // This command exists for the TS adapter to call so the JS side has a
       // reliable hook that "subscriptions are ready". Returns Ok immediately.
       Ok(())
   }
   ```

6. **Initial-value injection**
   In `desktop::init`, build a JS bootstrap snippet from the current snapshot and inject via `WebviewWindowBuilder::initialization_script` *for newly opened windows* and `eval` for already-open ones:
   ```rust
   let snapshot = platform::theme_snapshot();
   let script = format!(
       "document.documentElement.dataset.colorScheme = {scheme:?};
        document.documentElement.dataset.accentR = {ar};
        document.documentElement.dataset.accentG = {ag};
        document.documentElement.dataset.accentB = {ab};
        document.documentElement.style.setProperty('--nui-accent-r', {ar});
        document.documentElement.style.setProperty('--nui-accent-g', {ag});
        document.documentElement.style.setProperty('--nui-accent-b', {ab});",
       scheme = if matches!(snapshot.scheme, ColorScheme::Dark) { "dark" } else { "light" },
       ar = snapshot.accent.rgba[0], ag = snapshot.accent.rgba[1], ab = snapshot.accent.rgba[2],
   );
   for window in app.webview_windows().values() {
       let _ = window.eval(&script);
   }
   // Also register a window-event handler for newly opened windows that runs the same script.
   ```

7. **Permissions**
   - `permissions/autogenerated/commands/theme-subscribe.toml` (auto).
   - `permissions/default.toml`: add `allow-theme-subscribe`.

8. **Events**
   Per [02-rust-plugin.md § Events](../design/02-rust-plugin.md#events), all events use `native-ui://` topic prefix and are emitted via `app.emit(topic, payload)`.

9. **Tests**
   - macOS: integration test that toggles `defaults write -g AppleInterfaceStyle Dark` and verifies an event fires within 1s. (Manual; document.)
   - Windows: integration test toggles theme via registry and verifies event. (Manual.)
   - Linux: portal-based test under a Flatpak environment. (Manual; out of MVP automation.)

## Acceptance criteria

- [ ] After `desktop::init`, the four event topics (`native-ui://theme-changed`, `accent-changed`, `contrast-changed`, `reduced-motion-changed`) fire on system-setting changes for at least macOS and Windows.
- [ ] Initial `data-color-scheme`, `data-accent-{r,g,b}`, and `--nui-accent-{r,g,b}` are set on `<html>` *before first paint* — verified by the kitchen-sink ([task 19](./19-kitchen-sink-example.md)) showing no flash.
- [ ] `theme_subscribe` command is registered and callable from JS; returns immediately.
- [ ] `permissions/default.toml` includes `allow-theme-subscribe`.
- [ ] Subscription objects are Drop-clean on app shutdown — no memory leaks.
- [ ] On Linux, the subscription gracefully no-ops if the portal is unavailable (returns `Ok(())` and logs `tracing::warn!`).
- [ ] All four events emit at most once per real system change (no spurious duplicates).

## Out of scope

- Per-window subscriptions (vs app-global). MVP is app-global; per-window is a v1 nice-to-have.
- Subscription handle returned to JS for unsubscribe — MVP subscriptions are app-lifetime.

## Notes

- The macOS subscription uses `objc2::define_class!` for the observer class. This is the same pattern as [task 12](./12-macos-traffic-light-delegate.md); consider extracting a shared `define_observer!` helper.
- Windows `UISettings` events fire on a WinRT thread; the handler must marshal to the Tauri main thread for `app.emit`. Use `tokio::sync::mpsc` between the WinRT callback and a Tauri-side task.
- Linux `ashpd` `receive_setting_changed` returns a `futures::Stream`. Wrap in `tokio::spawn` per [05-platform-linux.md § threading](../design/05-platform-linux.md).
