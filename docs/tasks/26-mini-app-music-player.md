---
status: pending
phase: mini-apps
depends-on: ["19", "20"]
implements:
  - ../design/15-mini-apps.md
  - ../design/10-components.md
---

# 26 — Music Player mini app

## Goal

Build `examples/mini-music-react`: a local library music player with playlist management, global media key support via `tauri-plugin-global-shortcut`, library scanning via `tauri-plugin-fs`, and album art vibrancy. Opened as a new Tauri window from the kitchen-sink launcher.

## Steps

1. **Scaffold + deps**
   ```bash
   cd examples
   pnpm create tauri-app@latest mini-music-react --beta
   cd mini-music-react
   ```
   Third-party JS deps:
   ```json
   "@tauri-apps/plugin-fs": "^2",
   "@tauri-apps/plugin-global-shortcut": "^2",
   "@tauri-apps/plugin-store": "^2",
   "@tauri-apps/plugin-window-state": "^2",
   "@tauri-apps/plugin-dialog": "^2",
   "@tanstack/react-virtual": "^3",
   "music-metadata-browser": "^2"
   ```
   Cargo deps:
   ```toml
   tauri-plugin-fs = "2"
   tauri-plugin-global-shortcut = "2"
   tauri-plugin-store = "2"
   tauri-plugin-window-state = "2"
   tauri-plugin-dialog = "2"
   ```

2. **`bootstrap({ chrome: 'custom' })`**
   Call `bootstrap({ chrome: 'custom' })` in `main.tsx`. Apply `chrome.applyBackdrop({ material: 'underWindowBackground' })` on macOS.

3. **Library scanning**
   `File > Add Folder to Library…` → `dialog.open({ directory: true })` → `fs.readDir(path, { recursive: true })` → filter audio extensions (.mp3, .flac, .aac, .ogg, .m4a) → for each file: `fs.readFile(path)` as ArrayBuffer → `parseBuffer(buffer, path)` from `music-metadata-browser` → extract title, artist, album, duration, track number, album art → store in `tauri-plugin-store`. Show `<Spinner>` with track count during scan. Store folder paths for re-scan.

4. **Playback**
   Manage a single `<audio>` element via `PlayerContext`:
   - State: `{ currentTrack, isPlaying, position, duration, volume, shuffle, repeatMode }`
   - `useMediaSession()`: sets `navigator.mediaSession.metadata` (title, artist, album, artwork blob) for OS media HUD.
   - Shuffle: Fisher-Yates on the current track list, stored as shuffled index.
   - Repeat modes: off / all / one.

5. **Global shortcuts**
   Register in Rust:
   ```rust
   use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

   app.global_shortcut().on_shortcut("MediaPlayPause", |app, _, state| {
       if state == ShortcutState::Pressed {
           app.emit("media-play-pause", ()).unwrap();
       }
   })?;
   // Repeat for MediaNextTrack, MediaPreviousTrack, MediaStop
   ```
   Listen to events in JS and dispatch to `PlayerContext`. Show a "Media keys active" `<Badge>` in the sidebar footer. **These fire even when the window is minimized or in the background** — document this with a code comment.

6. **App layout**
   ```
   src/
   ├── main.tsx
   ├── App.tsx
   ├── components/
   │   ├── Sidebar.tsx           # Library sections + playlists
   │   ├── TrackList.tsx         # Virtualized song list
   │   ├── AlbumGrid.tsx         # Album art grid
   │   ├── NowPlayingBar.tsx     # Bottom transport bar
   │   ├── QueueSheet.tsx        # Slide-out sheet: up-next queue
   │   └── MiniPlayer.tsx        # Compact 300×120 window component
   ├── hooks/
   │   ├── usePlayer.ts
   │   ├── useLibrary.ts
   │   └── useGlobalShortcuts.ts
   ├── context/
   │   └── PlayerContext.tsx
   └── menu/schema.ts
   ```

7. **Transport bar**
   Pinned to window bottom. Contains: album art thumbnail (40×40, rounded), title/artist (marquee on overflow, respects `prefers-reduced-motion`), progress `<input type="range">` (platform-token-styled), time elapsed/remaining, play/pause, prev, next, volume slider, shuffle icon-button (`data-active` when on), repeat icon-button (cycles through modes), queue button.

8. **Queue sheet**
   `<Sheet>` sliding in from right. Shows up-next track list. Drag-to-reorder via pointer events on drag handles. "Clear Queue" action at top.

9. **Mini player**
   Separate Tauri window: `label: "mini-music-mini"`, 300×120, `resizable: false`, `decorations: false`. Shows album art (32×32), title/artist (truncated), play/pause, next. Opened from View menu or transport bar. Main window and mini player coexist; documenting hide-main as a v1.x enhancement.

10. **Playlists**
    Stored in `tauri-plugin-store` as `{ id, name, trackPaths: string[] }[]`. Create from sidebar action. Add track from context menu. Remove from context menu on playlist view.

11. **Menu schema**
    Apply the schema from [15-mini-apps.md](../design/15-mini-apps.md#music-player).

12. **Window state**
    `StateFlags::ALL`.

## Acceptance criteria

- [ ] Library scan imports all audio files from a chosen folder with correct title, artist, and album metadata.
- [ ] Playback: play, pause, seek via progress slider, next, previous, volume all work.
- [ ] Media keys (play/pause, next, prev) fire when the window is **not focused** (focus another app, press MediaPlayPause, verify).
- [ ] Shuffle produces a different track order; disabling shuffle restores the original order.
- [ ] Repeat All: after the last track, loops to the first.
- [ ] Repeat One: the same track plays again after ending.
- [ ] Queue sheet opens and shows up-next tracks; drag-to-reorder updates play order.
- [ ] Mini player opens and responds to media keys.
- [ ] Library state persists across restarts.
- [ ] "Media keys active" badge is visible in the sidebar.

## Out of scope

- Audio visualization (waveform, spectrum — v1.x).
- Timed lyrics (static ID3 lyrics fine; synced `.lrc` v1.x).
- Music streaming (local files only).
- Last.fm scrobbling.
- Auto-import on library folder change (file-watcher v1.x).
