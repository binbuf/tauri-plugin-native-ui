---
status: pending
phase: mini-apps
depends-on: ["19", "20"]
implements:
  - ../design/15-mini-apps.md
  - ../design/10-components.md
---

# 27 — NotePad mini app

## Goal

Build `examples/mini-notepad-react`: a functional plain-text editor with file open/save via `tauri-plugin-dialog` + `tauri-plugin-fs`, recent files via `tauri-plugin-store`, clipboard via `tauri-plugin-clipboard-manager`, Open File Location via `tauri-plugin-opener`, and a detailed status bar as the primary component showcase. Opened as a new Tauri window from the kitchen-sink launcher.

## Steps

1. **Scaffold + deps**
   ```bash
   cd examples
   pnpm create tauri-app@latest mini-notepad-react --beta
   cd mini-notepad-react
   ```
   Third-party JS deps:
   ```json
   "@tauri-apps/plugin-fs": "^2",
   "@tauri-apps/plugin-dialog": "^2",
   "@tauri-apps/plugin-store": "^2",
   "@tauri-apps/plugin-clipboard-manager": "^2",
   "@tauri-apps/plugin-opener": "^2",
   "@tauri-apps/plugin-window-state": "^2",
   "mark.js": "^8"
   ```
   Cargo deps:
   ```toml
   tauri-plugin-fs = "2"
   tauri-plugin-dialog = "2"
   tauri-plugin-store = "2"
   tauri-plugin-clipboard-manager = "2"
   tauri-plugin-opener = "2"
   tauri-plugin-window-state = "2"
   ```

2. **`bootstrap({ chrome: 'custom' })`**
   Call `bootstrap({ chrome: 'custom' })` in `main.tsx`. macOS: no backdrop (solid `--nui-window-bg` — text editors benefit from a stable surface). Windows: `chrome.applyBackdrop({ backdropType: 'Mica' })`.

3. **Editor**
   A `<textarea>` filling available height:
   - `resize: none`, `width: 100%`, `height: 100%`
   - Font: `var(--nui-font-mono)` (Cascadia Code on Windows, SF Mono on macOS, Source Code Pro on Linux)
   - Word wrap: CSS `white-space: pre` (off) or `pre-wrap` (on)
   - Zoom: `font-size: calc(var(--nui-text-base) * var(--notepad-zoom, 1))` — ±10% per step

4. **Dirty state tracking**
   Track `isDirty` in state. Update the `<Titlebar>` center slot on every change:
   - macOS: `• ${fileName}` (bullet prefix) when dirty
   - Windows: `*${fileName}` when dirty

5. **File operations**
   - **New:** If dirty, `dialog.ask('Save changes?', { okLabel: 'Save', cancelLabel: 'Don\'t Save' })`. If Save → run Save flow. Reset editor, `currentPath = null`, `isDirty = false`.
   - **Open (⌘O / Ctrl+O):** `dialog.open({ filters: [{ name: 'Text', extensions: ['txt', 'md', 'log', 'csv', '*'] }] })` → `fs.readTextFile(path)` → update editor and `currentPath`.
   - **Save (⌘S / Ctrl+S):** If `currentPath` known: `fs.writeTextFile(currentPath, content)` → `isDirty = false`. Else: run Save As.
   - **Save As (⌘⇧S / Ctrl+Shift+S):** `dialog.save({ defaultPath: basename(currentPath ?? 'Untitled.txt') })` → `fs.writeTextFile(path, content)` → update `currentPath`, `isDirty = false`.
   - **Recent files:** On every open/save, prepend `{ path, lastOpened: Date.now() }` to store array (max 10). Recent Files submenu reads from store; call `menu.applyDeclarative()` again after updating it.

6. **Find and Find & Replace**
   A `<Toolbar>` that slides in below the `<Titlebar>` on ⌘F / Ctrl+F. Contains: close button (Esc), search input, match count badge, Previous/Next buttons. Replace variant adds replace input + "Replace" and "Replace All" buttons. Use `mark.js` to highlight matches. Dismiss with Esc or close button.

7. **Status bar** ← signature component
   Fixed at bottom. Fields left-to-right:
   - Line count: "1,234 lines"
   - Char count: "5,678 chars" (if selection: "42 selected")
   - Cursor position: "Ln 45, Col 12"
   - Encoding: "UTF-8" (read-only in this version)
   - Line endings: "LF" (or "CRLF" / "CR") — click to cycle; updates normalization on next save
   - Zoom level: "100%" with `−` and `+` affordances inline

   `View > Status Bar` check item shows/hides it. Visibility saved to `tauri-plugin-store`.

8. **Clipboard integration**
   Edit > Copy: `clipboardManager.writeText(selectedText)`.
   Edit > Paste: `clipboardManager.readText()` → insert at cursor.

   **Platform divergence note:** On macOS, `PredefinedMenuItem::Copy/Paste` entries in the `MenuSchema` reach the textarea via NSApp's first-responder chain without JS handlers. On Windows with the custom-chrome HTML menu bar, the predefined items do not connect to the browser's first-responder chain — we wire the click handlers to `tauri-plugin-clipboard-manager` explicitly. This is a documented teaching moment about platform divergence that developers building real Tauri apps need to understand.

9. **Open File Location**
   `File > Open File Location`: `opener.openPath(dirname(currentFilePath))`. Disabled when `currentPath === null`.

10. **Menu schema**
    Apply the schema from [15-mini-apps.md](../design/15-mini-apps.md#notepad). The Recent Files submenu requires calling `menu.applyDeclarative()` again after each file open/save to update the submenu items.

11. **Window state**
    `StateFlags::ALL`.

## Acceptance criteria

- [ ] Open file via dialog → editor shows correct content, titlebar shows filename.
- [ ] Save writes current content to disk (verify with an external text editor).
- [ ] Save As opens a save dialog; subsequent Ctrl+S saves to the new path.
- [ ] Dirty state: `•` / `*` prefix appears on first keystroke, disappears on save.
- [ ] Recent Files submenu populates after opening a file; clicking it opens that file.
- [ ] Find highlights all matches; ⌘G / Ctrl+G advances to next match.
- [ ] Find & Replace: "Replace All" replaces all instances and updates the match count.
- [ ] Status bar shows accurate line count, char count, cursor position, encoding, and line endings.
- [ ] `View > Status Bar` check item hides/shows the status bar.
- [ ] Edit > Copy via menu writes selected text to OS clipboard (verify by pasting elsewhere).
- [ ] `File > Open File Location` is disabled when no file is open; opens Finder/Explorer at the correct path when active.
- [ ] Word wrap toggles correctly.
- [ ] Zoom In/Out changes font size; Reset Zoom returns to 100%.
- [ ] Window size and position are restored on relaunch.

## Out of scope

- Syntax highlighting (plain text only; syntax highlighting belongs in a code editor component, v1.x).
- Rich text or Markdown preview.
- Multiple tabs or multiple open documents per window (one document per window).
- Spell check (browser/OS `spellcheck` attribute on the textarea is a free side-effect; no additional integration needed).
