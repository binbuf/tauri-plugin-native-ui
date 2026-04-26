---
status: draft
---

# 15 — Mini App Gallery

Five genuinely usable example applications that demonstrate the plugin alongside the official `tauri-apps/plugins-workspace` ecosystem. Implemented in v1.0 (tasks 23–27); launcher cards are present in the MVP kitchen-sink with "Coming in v1.0" state.

## Philosophy

The mini apps are not parade-of-features demos. Each one:

- Has a coherent user task (scheduling, calculating, managing contacts, listening to music, editing text).
- Uses the plugin's chrome and component surfaces as a real app would.
- Integrates at least one official Tauri plugin from `tauri-apps/plugins-workspace`, demonstrating that `tauri-plugin-native-ui` composes cleanly with the ecosystem without conflicting.
- Chooses its chrome mode for a real reason, not for variety.

Each app is architecturally isolated: its own workspace package under `examples/`, its own `main.tsx` with its own `bootstrap()` call, its own `tauri.conf.json`. The kitchen-sink opens each one as a new `WebviewWindow`; they share no React state.

## Shared patterns

All five mini apps:

- Use `tauri-plugin-window-state` to persist window size and position across launches (`AppHandleExt::restore_state(StateFlags::ALL)` on open, `save_state` on close). Exception: Calculator saves position only — see §Calculator.
- Include a `Help > Check for Updates…` menu item (wired to the kitchen-sink's update flow or a no-op stub; full implementation is a v1.x enhancement).
- Follow the `File / Edit / View / Window / Help` menu structure where applicable, using `PredefinedMenuItem` variants (Undo, Copy, Paste, etc.) so platform-native accelerators and first-responder chains are preserved.
- Each gets its own `capabilities/mini-{app}.json5` file with minimum required permissions (least-privilege; the kitchen-sink main window never receives mini-app permissions).

## Per-app design

### Chrome mode summary

| App | Chrome mode | Backdrop | Rationale |
|---|---|---|---|
| Calendar | `native` | macOS: sidebar vibrancy; Windows: Mica | Long-session productivity app; native chrome integrates with the OS task switcher |
| Calculator | `custom` | macOS: windowBackground vibrancy; Windows: Mica | Compact utility; custom chrome gives full vibrancy coverage, matching Calculator.app aesthetic |
| Contacts | `native` | macOS: sidebar vibrancy; Windows: Mica | Master-detail app; native chrome + sidebar vibrancy gives Addressbook.app aesthetic |
| Music Player | `custom` | macOS: underWindowBackground vibrancy; Windows: Mica | Album art → ambient vibrancy; custom chrome removes OS titlebar so the window is one continuous surface |
| NotePad | `custom` | macOS: none (solid); Windows: Mica | Custom chrome enables filename-in-titlebar and HTML menu bar showcase on Windows |

---

### Calendar

**Identity:** A local-only calendar with month/week/day views, event reminders, and .ics import. Like Google Calendar but without cloud sync.

**Package:** `examples/mini-calendar-react`

**Window config:**
- `label: "mini-calendar"`, `title: "Calendar"`, `width: 1100`, `height: 750`, `minWidth: 800`, `minHeight: 600`
- `decorations: true`, `transparent: false`
- macOS: `titleBarStyle: "Overlay"` (sidebar vibrancy shows through the left panel)

**Third-party plugins:**
- `tauri-plugin-notification` — when an event has `reminder_minutes > 0`, schedule a native OS notification. Fires even when the window is minimized. This is the canonical showcase for this plugin.
- `tauri-plugin-sql` (SQLite) — event persistence. DB migrations: `calendars(id, name, color, is_default)`, `events(id, calendar_id, title, description, location, start_ts, end_ts, all_day, reminder_minutes, recurrence_json, created_at, updated_at)`. Seed one default "Personal" calendar on first run.
- `tauri-plugin-store` — user preferences (default view, week-start day, show/hide declined events).
- `tauri-plugin-window-state` — `StateFlags::ALL` (size + position).
- `tauri-plugin-dialog` + `tauri-plugin-fs` — .ics import (file picker → read → parse with `ical.js`).

**Menu:**
- File: New Event (⌘N / Ctrl+N), New Calendar, ─, Import (.ics)…, Export (.ics)…, ─, Close Window
- Edit: Undo/Redo (predefined), ─, Cut/Copy/Paste (predefined), ─, Find Events (⌘F / Ctrl+F)
- View: Day / Week / Month (three check items, mutually exclusive), ─, Go to Today (⌘T / Ctrl+T), ─, Show Declined Events (check item)
- Window: (standard predefined set)
- Help: Calendar Help, ─, Check for Updates…

**Features:** Month view (7×5/6 grid with colored event chips), Week view (time-slot columns), Day view (single column). Event CRUD via `EventForm` popover on date click. Color-coded calendars in the sidebar. .ics import.

**Components exercised:** Sidebar, Resizable panes, Toolbar (view switcher), Toasts, Popups/popovers, Tooltips.

**Capabilities:** `native-ui:allow-chrome`, `notification:default`, `sql:default`, `store:default`, `window-state:default`, `dialog:default`, `fs:allow-read` (scoped to user-selected .ics files).

---

### Calculator

**Identity:** A four-mode calculator (Standard, Scientific, Programmer, Currency) with full keyboard input, calculation history, and clipboard integration. Like Windows Calculator but cross-platform.

**Package:** `examples/mini-calculator-react`

**Window config:**
- `label: "mini-calculator"`, `title: "Calculator"`, `width: 320`, `height: 500`
- Standard mode: `resizable: false`. Scientific/Programmer: `resizable: true`, larger initial size.
- `decorations: false`, `transparent: true`

**Third-party plugins:**
- `tauri-plugin-clipboard-manager` — "Copy" button and ⌘C / Ctrl+C write the current display value to the clipboard. Show a transient "Copied!" label. This is the canonical showcase for this plugin.
- `tauri-plugin-store` — persist last mode (Standard/Scientific/Programmer/Currency) and the last 20 calculations.
- `tauri-plugin-window-state` — `StateFlags::POSITION` **only** (not `ALL`). The window size is mode-determined; saving size would conflict with mode-based resize. This is a documented exception to the shared pattern.

**Menu:**
- View: Standard / Scientific / Programmer / Currency (four check items, mutually exclusive)
- Edit: Copy Result (⌘C / Ctrl+C), Paste (predefined), ─, History (⌘H / Ctrl+H)
- Window: (standard predefined set)
- Help: Calculator Help

**Features:** Standard (basic arithmetic, 4×5 grid), Scientific (trig, log, powers, factorial — wider window), Programmer (hex/dec/oct/bin display toggle, bitwise ops — decimal point disabled), Currency (two-field converter with locally-stored exchange rates). History slide-out sheet (last 20 calculations, click-to-paste result). Full keyboard input (0–9, operators, Enter, Esc, Backspace). Window resizes on mode change via `getCurrentWebviewWindow().setSize()`.

**Components exercised:** Toolbar segmented control (mode switcher), Slide-out sheet (history), Toasts ("Copied!"), Context menus (right-click display area).

**Capabilities:** `native-ui:allow-chrome`, `clipboard-manager:default`, `store:default`, `window-state:default`.

---

### Contacts

**Identity:** A local contacts manager with groups, search, and vCard import/export. Like Google Contacts but without cloud sync.

**Package:** `examples/mini-contacts-react`

**Window config:**
- `label: "mini-contacts"`, `title: "Contacts"`, `width: 900`, `height: 650`, `minWidth: 700`, `minHeight: 500`
- `decorations: true`, `transparent: false`
- macOS: `titleBarStyle: "Overlay"`

**Third-party plugins:**
- `tauri-plugin-sql` (SQLite) — contact persistence. DB: `contacts(id, first_name, last_name, nickname, email_json, phone_json, address_json, birthday, url, notes, avatar_path, group_id, created_at, updated_at)`, `groups(id, name, color, is_smart, smart_filter_json)`.
- `tauri-plugin-dialog` — vCard import file picker (`.vcf`); vCard export save dialog. Canonical showcase for `@tauri-apps/plugin-dialog`.
- `tauri-plugin-fs` — `readTextFile` for import, `writeTextFile` for export.
- `tauri-plugin-store` — UI state (selected group, last search, preferred view mode).
- `tauri-plugin-window-state` — `StateFlags::ALL`.

**Menu:**
- File: New Contact (⌘N / Ctrl+N), ─, Import vCard (.vcf)…, Export vCard…, ─, Close Window
- Edit: Undo/Redo (predefined), ─, Cut/Copy/Paste (predefined), ─, Delete Contact, ─, Find (⌘F / Ctrl+F)
- View: List / Card view (check items), ─, Show Groups (check item)
- Window: (standard predefined set)
- Help: Contacts Help

**Features:** Three-pane layout using `<ResizablePanes>` (groups sidebar ~180px | virtualized contact list ~280px | detail). Alphabetically grouped contact list with sticky section headers (TanStack Virtual). Initials avatar with group-colored background. Live search (150ms debounce). vCard import via `dialog` + `fs` + `vcf` npm package (MIT); batch SQL insert. vCard export via `dialog` + `fs`. Delete with Toast "Contact deleted. Undo?" (5s).

**Components exercised:** Sidebar, List view, Resizable panes, Badges (count per group), Toasts, Tooltips, Popups.

**Capabilities:** `native-ui:allow-chrome`, `sql:default`, `dialog:default`, `fs:allow-read` (scoped), `fs:allow-write` (scoped), `store:default`, `window-state:default`.

---

### Music Player

**Identity:** A local library music player with playlist management, global media key support, and album art vibrancy. Like Apple Music but local-only.

**Package:** `examples/mini-music-react`

**Window config:**
- `label: "mini-music"`, `title: "Music"`, `width: 1000`, `height: 680`, `minWidth: 800`, `minHeight: 560`
- `decorations: false`, `transparent: true`
- macOS: `trafficLightPosition: { x: 16, y: 18 }`

**Third-party plugins:**
- `tauri-plugin-fs` — `readDir` recursive to scan a chosen folder for audio files (.mp3, .flac, .aac, .ogg, .m4a). Metadata parsed in JS by `music-metadata-browser` (MIT, parses ID3/Vorbis from ArrayBuffer).
- `tauri-plugin-global-shortcut` — register `MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`, `MediaStop`. These fire **even when the window is minimized or not focused**. This is the canonical showcase for this plugin. Show a "Media keys active" badge in the UI.
- `tauri-plugin-store` — library folder paths, playlist definitions, playback state (last track, position, volume, shuffle, repeat mode).
- `tauri-plugin-window-state` — `StateFlags::ALL`. Audio: HTML `<audio>` element (no extra plugin needed).

**Menu:**
- File: Add to Library…, Add Folder to Library…, ─, Close Window
- Edit: (predefined edit ops)
- View: Songs / Albums / Artists / Playlists (check items), ─, Show Lyrics (check), Show Queue (check), ─, Mini Player (⌘M / Ctrl+M)
- Controls: Play/Pause (Space), Next Track (⌘→ / Ctrl+→), Previous Track (⌘← / Ctrl+←), ─, Shuffle (check), Repeat Off / Repeat All / Repeat One (check items), ─, Volume Up/Down
- Window: (standard predefined set)
- Help: Music Player Help

**Features:** Library sidebar (Songs, Albums, Artists, Playlists sections). Virtualized song list and album grid. Transport bar at bottom (album art thumbnail, title/artist, progress slider, play/pause, prev/next, volume slider, shuffle toggle, repeat toggle, queue button). Queue slide-out sheet (up-next list with drag-to-reorder). Mini Player: separate compact window `mini-music-mini` at 300×120px (shows art, title, play/pause, next). `useMediaSession` for OS media session metadata.

**Components exercised:** Sidebar, List view, Toolbar (library tabs), Slide-out sheet (queue), Progress bars (transport scrubber), Spinners (library loading), Toasts, Badges (unplayed count).

**Capabilities:** `native-ui:allow-chrome`, `fs:allow-read` (scoped to music directories), `global-shortcut:default`, `store:default`, `window-state:default`.

---

### NotePad

**Identity:** A functional plain-text editor with file open/save, find/replace, and a detailed status bar. Like Windows NotePad but with a polished cross-platform chrome.

**Package:** `examples/mini-notepad-react`

**Window config:**
- `label: "mini-notepad"`, `title: "Untitled — NotePad"`, `width: 800`, `height: 600`, `minWidth: 500`, `minHeight: 400`
- `decorations: false`, `transparent: true`
- macOS: `trafficLightPosition: { x: 19, y: 22 }`

**Titlebar:** Custom chrome titlebar center slot shows the current filename. Dirty indicator: `• ` prefix on macOS, `*` prefix on Windows (e.g., `• Untitled` or `*Untitled`).

**Third-party plugins:**
- `tauri-plugin-fs` — `readTextFile` (open), `writeTextFile` (save/save-as). Primary plugin.
- `tauri-plugin-dialog` — `open()` filtered to `.txt/.md/.log/.csv` for Open; `save()` for Save As. Canonical showcase for `@tauri-apps/plugin-dialog`.
- `tauri-plugin-store` — recent files list (array of `{path, lastOpened}`, max 10), preferences (word wrap, zoom level, line endings).
- `tauri-plugin-clipboard-manager` — Edit > Copy/Paste use `writeText`/`readText` **explicitly** (not the browser clipboard API). On macOS, predefined menu items use NSApp's first-responder chain natively; on Windows with a custom-chrome HTML menu bar, explicit plugin calls are required. This divergence is a documented teaching moment.
- `tauri-plugin-opener` — `File > Open File Location` calls `openPath(dirname(currentFilePath))`, opening Finder/Explorer. Disabled when no file is open.
- `tauri-plugin-window-state` — `StateFlags::ALL`.

**Menu:**
- File: New (⌘N / Ctrl+N), Open… (⌘O / Ctrl+O), ─, Save (⌘S / Ctrl+S), Save As… (⌘⇧S / Ctrl+Shift+S), ─, Open File Location, ─, Recent Files (submenu, up to 10 from store), ─, Close Window
- Edit: Undo/Redo (predefined), ─, Cut/Copy/Paste/Select All (predefined), ─, Find (⌘F / Ctrl+F), Find & Replace (⌘H / Ctrl+H), ─, Go to Line (⌘G / Ctrl+G)
- View: Word Wrap (check, ⌘W toggle), ─, Zoom In (⌘+ / Ctrl++), Zoom Out (⌘- / Ctrl+-), Reset Zoom (⌘0 / Ctrl+0), ─, Status Bar (check — show/hide)
- Format: Font… (stub), ─, Line Endings: LF / CRLF / CR (check items, mutually exclusive)
- Window: (standard predefined set)
- Help: NotePad Help

**Features:** `<textarea>` editor with platform monospace font stack. Word wrap (CSS `white-space` toggle). Zoom (CSS font-size variable). Dirty state tracking. Find/Replace in-window toolbar (slides in below titlebar, `mark.js` for highlighting, Esc to dismiss). Status bar: line count, char count (selection-aware), cursor position (Ln:Col), encoding (UTF-8), line endings (click-to-cycle), zoom level (with ±).

**Components exercised:** Status bar (signature showcase — the primary component this app was built for), Toolbar (`<Toolbar>` for the Find/Replace bar that slides in).

**Capabilities:** `native-ui:allow-chrome`, `native-ui:allow-menu-mutate`, `fs:allow-read`, `fs:allow-write`, `dialog:default`, `store:default`, `clipboard-manager:default`, `opener:default`, `window-state:default`.

---

## Opening mini apps from the kitchen-sink

The kitchen-sink `Home.tsx` opens each mini app as a new Tauri window via `@tauri-apps/api/webviewWindow`:

```ts
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";

function openCalendar() {
  new WebviewWindow("mini-calendar", {
    url: "mini-apps/calendar/index.html",
    title: "Calendar",
    width: 1100,
    height: 750,
    decorations: true,
  });
}
```

Each mini app's entry point loads its own bundled `main.tsx` which calls `bootstrap()` independently. Window configs with `create: false` exist in `tauri.conf.json` so they aren't opened at startup. In the MVP kitchen-sink (before tasks 23–27 are complete), the "Open" buttons in the launcher cards are disabled with a "Coming in v1.0" tooltip.
