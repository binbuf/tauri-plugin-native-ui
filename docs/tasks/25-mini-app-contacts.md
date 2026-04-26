---
status: pending
phase: mini-apps
depends-on: ["19", "20"]
implements:
  - ../design/15-mini-apps.md
  - ../design/10-components.md
---

# 25 — Contacts mini app

## Goal

Build `examples/mini-contacts-react`: a full-featured local contacts manager with groups, search, and vCard import/export via `tauri-plugin-dialog` + `tauri-plugin-fs`, and SQLite persistence via `tauri-plugin-sql`. Opened as a new Tauri window from the kitchen-sink launcher.

## Steps

1. **Scaffold + deps**
   ```bash
   cd examples
   pnpm create tauri-app@latest mini-contacts-react --beta
   cd mini-contacts-react
   ```
   Third-party JS deps:
   ```json
   "@tauri-apps/plugin-sql": "^2",
   "@tauri-apps/plugin-dialog": "^2",
   "@tauri-apps/plugin-fs": "^2",
   "@tauri-apps/plugin-store": "^2",
   "@tauri-apps/plugin-window-state": "^2",
   "@tanstack/react-virtual": "^3",
   "vcf": "^2"
   ```
   Cargo deps:
   ```toml
   tauri-plugin-sql = { version = "2", features = ["sqlite"] }
   tauri-plugin-dialog = "2"
   tauri-plugin-fs = "2"
   tauri-plugin-store = "2"
   tauri-plugin-window-state = "2"
   ```

2. **`bootstrap({ chrome: 'native' })`**
   Call `bootstrap({ chrome: 'native' })` in `main.tsx`. Apply sidebar vibrancy on macOS after mount.

3. **Database**
   Migrations in `src-tauri/migrations/001_init.sql`:
   ```sql
   CREATE TABLE IF NOT EXISTS groups (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     color TEXT NOT NULL DEFAULT '#4285F4',
     is_smart INTEGER NOT NULL DEFAULT 0,
     smart_filter_json TEXT
   );
   CREATE TABLE IF NOT EXISTS contacts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     first_name TEXT,
     last_name TEXT,
     nickname TEXT,
     email_json TEXT NOT NULL DEFAULT '[]',
     phone_json TEXT NOT NULL DEFAULT '[]',
     address_json TEXT NOT NULL DEFAULT '[]',
     birthday TEXT,
     url TEXT,
     notes TEXT,
     avatar_path TEXT,
     group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
     created_at INTEGER NOT NULL DEFAULT (unixepoch()),
     updated_at INTEGER NOT NULL DEFAULT (unixepoch())
   );
   INSERT INTO groups (name, color) VALUES ('All Contacts', '#4285F4');
   ```

4. **App layout**
   ```
   src/
   ├── main.tsx
   ├── App.tsx
   ├── pages/
   │   └── ContactsPage.tsx     # three-pane layout
   ├── components/
   │   ├── GroupsSidebar.tsx    # left pane: groups list with badges
   │   ├── ContactList.tsx      # middle pane: virtualized alphabetical list
   │   ├── ContactDetail.tsx    # right pane: read view
   │   ├── ContactForm.tsx      # edit/create form
   │   └── SearchBar.tsx
   ├── hooks/
   │   ├── useContacts.ts
   │   └── useGroups.ts
   ├── db.ts
   └── menu/schema.ts
   ```

5. **Three-pane layout**
   Use `<ResizablePanes>`: groups sidebar (default ~180px, min 140px) | contact list (default ~280px, min 200px, virtualized) | detail pane (fills remaining). Save pane widths to `tauri-plugin-store`.

6. **Contact list**
   TanStack Virtual for virtualization. Contacts sorted by last name, then first name; grouped by first letter with sticky section headers. Each row: initials avatar (colored by group color), full name, primary email (truncated). Selected row highlighted with `--nui-accent`. Live search: debounced 150ms, filters on name + email + phone.

7. **Group badges**
   Each group in the sidebar shows a `<Badge>` with its contact count. Updates whenever the contact list changes.

8. **Contact detail**
   Shows all contact fields. Edit button opens `ContactForm` as full-pane replacement. Delete: SQL DELETE + Toast "Contact deleted. Undo?" (5s; if Undo clicked within 5s, re-INSERT with original `id`).

9. **vCard import**
   `File > Import vCard…` → `dialog.open({ filters: [{ name: 'vCard', extensions: ['vcf'] }], multiple: false })` → `fs.readTextFile(path)` → `vcf.parse(content)` → batch SQL INSERT → Toast "Imported N contacts".

10. **vCard export**
    Selected contact → `dialog.save({ defaultPath: `${last}_${first}.vcf` })` → generate vCard 3.0 string → `fs.writeTextFile(path, vcardString)`.

11. **Menu schema**
    Apply the schema from [15-mini-apps.md](../design/15-mini-apps.md#contacts).

12. **Window state**
    `StateFlags::ALL`.

## Acceptance criteria

- [ ] Three-pane layout renders with draggable separators; pane widths persist across restarts.
- [ ] Contact list with 10,000 contacts (seed script in `scripts/seed-contacts.ts`) scrolls without lag.
- [ ] Importing a `.vcf` file creates the correct number of DB records and shows a Toast.
- [ ] Exporting a contact produces a valid vCard 3.0 file (validate with `vcf.parse` on the output).
- [ ] Search filters in real-time; debounce ≤150ms.
- [ ] Group badges show accurate counts after create/delete.
- [ ] Delete with Undo: contact removed; Undo within 5s re-inserts it.
- [ ] Window size and position are restored on relaunch.
- [ ] Sidebar vibrancy applies correctly on macOS.

## Out of scope

- CardDAV / Google Contacts / iCloud sync.
- Smart groups UI (`is_smart` column is scaffolded; filter logic and creation UI are v1.x).
- Avatar/photo picking (`avatar_path` column is scaffolded; photo import UI is v1.x).
