---
status: pending
phase: mini-apps
depends-on: ["19", "20"]
implements:
  - ../design/15-mini-apps.md
  - ../design/10-components.md
---

# 23 — Calendar mini app

## Goal

Build `examples/mini-calendar-react`: a genuinely usable local-only calendar with month/week/day views, event CRUD, color-coded calendars, .ics import, and event reminders via `tauri-plugin-notification`. Opened as a new Tauri window from the kitchen-sink launcher.

## Steps

1. **Scaffold**
   ```bash
   cd examples
   pnpm create tauri-app@latest mini-calendar-react --beta
   cd mini-calendar-react
   ```
   Replace workspace deps: `@native-ui/react`, `@native-ui/icons`, `@native-ui/tokens`, `@native-ui/tauri`.
   Add third-party JS deps:
   ```json
   "@tauri-apps/plugin-notification": "^2",
   "@tauri-apps/plugin-sql": "^2",
   "@tauri-apps/plugin-store": "^2",
   "@tauri-apps/plugin-window-state": "^2",
   "@tauri-apps/plugin-dialog": "^2",
   "@tauri-apps/plugin-fs": "^2",
   "ical.js": "^2"
   ```
   `src-tauri/Cargo.toml`:
   ```toml
   tauri-plugin-notification = "2"
   tauri-plugin-sql = { version = "2", features = ["sqlite"] }
   tauri-plugin-store = "2"
   tauri-plugin-window-state = "2"
   tauri-plugin-dialog = "2"
   tauri-plugin-fs = "2"
   ```

2. **Plugin registration**
   `src-tauri/src/lib.rs`:
   ```rust
   pub fn run() {
       tauri::Builder::default()
           .plugin(tauri_plugin_native_ui::init())
           .plugin(tauri_plugin_notification::init())
           .plugin(tauri_plugin_sql::Builder::default().build())
           .plugin(tauri_plugin_store::Builder::default().build())
           .plugin(tauri_plugin_window_state::Builder::default().build())
           .plugin(tauri_plugin_dialog::init())
           .plugin(tauri_plugin_fs::init())
           .run(tauri::generate_context!())
           .expect("error while running tauri application");
   }
   ```

3. **Database setup**
   Create `src-tauri/migrations/001_init.sql`:
   ```sql
   CREATE TABLE IF NOT EXISTS calendars (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     color TEXT NOT NULL DEFAULT '#4285F4',
     is_default INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
     title TEXT NOT NULL,
     description TEXT,
     location TEXT,
     start_ts INTEGER NOT NULL,
     end_ts INTEGER NOT NULL,
     all_day INTEGER NOT NULL DEFAULT 0,
     reminder_minutes INTEGER,
     recurrence_json TEXT,
     created_at INTEGER NOT NULL DEFAULT (unixepoch()),
     updated_at INTEGER NOT NULL DEFAULT (unixepoch())
   );
   INSERT INTO calendars (name, color, is_default) VALUES ('Personal', '#4285F4', 1);
   ```
   Initialize with `Database.load('sqlite:calendar.db')` in `src/db.ts`.

4. **`bootstrap({ chrome: 'native' })`**
   In `main.tsx`, call `bootstrap({ chrome: 'native' })` before render. Apply `chrome.applyBackdrop({ material: 'sidebar' })` to the sidebar panel on macOS after mount.

5. **App layout**
   ```
   src/
   ├── main.tsx
   ├── App.tsx
   ├── pages/
   │   ├── MonthView.tsx
   │   ├── WeekView.tsx
   │   └── DayView.tsx
   ├── components/
   │   ├── Sidebar.tsx          # calendar list using <Sidebar>
   │   ├── EventForm.tsx        # create/edit popover
   │   ├── EventChip.tsx        # compact event in month grid
   │   └── TimeGrid.tsx         # shared week/day time-slot grid
   ├── hooks/
   │   ├── useEvents.ts         # queries tauri-plugin-sql
   │   ├── useCalendars.ts
   │   └── useNotifications.ts  # schedules via tauri-plugin-notification
   ├── db.ts
   └── menu/schema.ts
   ```
   Use TanStack Router for routing between views.

6. **Month view**
   CSS grid (7 columns × 5 or 6 rows). Events as colored chips (max 3 visible + "+N more" overflow chip). Click day cell → navigate to Day view. Click event chip → open `EventForm` for edit. Click "+N more" → overflow popover.

7. **Week view**
   Time column (30-min slots, 00:00–23:30). Seven day columns with events as absolutely-positioned blocks. All-day row at top. Scroll to current time on mount.

8. **Day view**
   Single time column, same slot layout as week view.

9. **Event CRUD**
   `EventForm` as a `<Popover>` anchored to the clicked element. Fields: title (required), calendar selector, start/end date+time, all-day toggle, location, notes, reminder dropdown (None / 5 min / 15 min / 30 min / 1 hour / 1 day). On save: SQL INSERT/UPDATE, schedule notification if `reminder_minutes` is set. On delete: SQL DELETE, cancel notification, show confirmation Toast.

10. **Notifications**
    On event save with `reminder_minutes > 0`, call `tauri-plugin-notification`'s `scheduleNotification()` with `schedule: { at: new Date(startTs - reminderMinutes * 60_000) }`. Request notification permission on first event save (once; store result in `tauri-plugin-store`).

11. **.ics import**
    `File > Import…` → `dialog.open({ filters: [{ name: 'iCalendar', extensions: ['ics'] }] })` → `fs.readTextFile(path)` → parse with `ICAL.parse()` from `ical.js` → batch INSERT events → Toast "Imported N events".

12. **Menu schema**
    Apply the schema from [15-mini-apps.md](../design/15-mini-apps.md#calendar) using `menu.applyDeclarative()`.

## Acceptance criteria

- [ ] Month, week, and day views render with real DB data.
- [ ] Creating an event with a 15-minute reminder fires a native OS notification at the correct time, even when the window is minimized.
- [ ] Events persist across app restarts (SQLite).
- [ ] Calendar sidebar shows all calendars with their colors; toggling visibility hides/shows their events.
- [ ] Window size and position are restored on relaunch.
- [ ] .ics import creates the correct number of events in the DB and shows a Toast.
- [ ] Menu actions (New Event ⌘N, Go to Today, View mode switches) all work.
- [ ] Sidebar vibrancy applies correctly on macOS.

## Out of scope

- CalDAV / Google Calendar / Exchange sync.
- Recurring event UI (the `recurrence_json` column is scaffolded; creation UI and expansion logic are v1.x).
- Multi-window (one Calendar window at a time; a second `open()` call focuses the existing window).
