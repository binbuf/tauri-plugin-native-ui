// SPDX-License-Identifier: MIT OR Apache-2.0

use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

/// Return the chrome mode stored in `chrome-prefs.json`. Defaults to
/// `"custom"` so new installs open in custom chrome.
#[tauri::command]
fn get_chrome_mode(app: AppHandle) -> String {
    app.store("chrome-prefs.json")
        .ok()
        .and_then(|s| s.get("chrome_mode"))
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_else(|| "custom".to_string())
}

/// Persist a new chrome mode and exit so the OS or `tauri dev` restarts the
/// process in the new configuration.
#[tauri::command]
fn set_chrome_mode(app: AppHandle, mode: String) {
    if let Ok(store) = app.store("chrome-prefs.json") {
        store.set("chrome_mode", serde_json::json!(mode));
        let _ = store.save();
    }
    // Exit 0 — in `tauri dev` the watcher restarts; in production the user
    // relaunches. Use tauri-plugin-process for a seamless relaunch.
    std::process::exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_native_ui::Builder::new().build())
        .setup(|app| {
            // Read the chrome mode before showing the window so we can
            // configure decorations first (avoids a flash of unstyled chrome).
            let chrome_mode = app
                .store("chrome-prefs.json")
                .ok()
                .and_then(|s| s.get("chrome_mode"))
                .and_then(|v| v.as_str().map(String::from))
                .unwrap_or_else(|| "custom".to_string());

            if let Some(window) = app.get_webview_window("main") {
                // Force decorations to match chrome_mode in both directions.
                // tauri-plugin-window-state restores DECORATIONS, so without
                // this the OS frame leaks back in after toggling native → custom.
                let _ = window.set_decorations(chrome_mode == "native");
                let _ = window.show();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_chrome_mode, set_chrome_mode])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
