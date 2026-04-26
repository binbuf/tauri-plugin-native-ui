---
status: pending
phase: menu-tray
depends-on: ["13", "15"]
implements:
  - ../design/07-menu-and-tray.md
  - ../design/06-chrome-modes.md
---

# 16 — Custom-chrome menu bar (Win/Linux)

## Goal

Render the `<MenuBar>` React component that displays the same `MenuSchema` as an HTML menu bar in `chrome: 'custom'` mode on Windows and Linux. Returns `null` on macOS (global menu only) and on `chrome: 'native'` (OS draws it).

## Steps

1. **`MenuSchemaProvider`**
   The schema needs to be readable by both the Rust reconciler ([task 15](./15-menu-reconciler.md)) AND the `<MenuBar>` HTML renderer. We store it in a React context.

   `packages/react/src/providers/MenuSchemaProvider.tsx`:
   ```tsx
   import { createContext, useContext, useEffect, useState } from "react";
   import { menuApplyDeclarative, type MenuSchema } from "@native-ui/tauri";

   const MenuSchemaContext = createContext<MenuSchema | null>(null);

   export function MenuSchemaProvider({ schema, children }: { schema: MenuSchema; children: React.ReactNode }) {
     useEffect(() => { menuApplyDeclarative(schema).catch(console.error); }, [JSON.stringify(schema)]);
     return <MenuSchemaContext.Provider value={schema}>{children}</MenuSchemaContext.Provider>;
   }

   export const useMenuSchema = (): MenuSchema | null => useContext(MenuSchemaContext);
   ```

2. **`<MenuBar>` component**
   `packages/react/src/chrome/MenuBar.tsx`:
   ```tsx
   import { useState } from "react";
   import { useMenuSchema } from "../providers/MenuSchemaProvider";
   import { getChromeMode, getPlatform } from "../bootstrap";
   import { invoke } from "@tauri-apps/api/core";
   import { emit } from "@tauri-apps/api/event";

   export function MenuBar() {
     if (getChromeMode() !== "custom") return null;
     const platform = getPlatform();
     if (platform === "macos") return null;
     // (Linux KDE filter could go here once Linux work resumes)

     const schema = useMenuSchema();
     const [openId, setOpenId] = useState<string | null>(null);

     if (!schema) return null;

     return (
       <nav role="menubar" className="nui-menubar" data-platform={platform}>
         {schema.items.map(node =>
           node.type === "submenu" ? (
             <SubmenuTrigger
               key={node.id}
               node={node}
               open={openId === node.id}
               onToggle={() => setOpenId(openId === node.id ? null : node.id)}
               onClose={() => setOpenId(null)}
             />
           ) : null
         )}
       </nav>
     );
   }
   ```

   `<SubmenuTrigger>` opens a `<Popover>` (Floating UI) with submenu items. We use Zag.js's `menu` machine for the keyboard / focus / type-ahead behavior. (Add `@zag-js/menu` and `@zag-js/react` to `packages/react/dependencies` for this task.)

   Each leaf item invocation emits `native-ui://menu-action` with `{ id, checked? }` so the consumer's listener (whether the OS native menu triggered it or the HTML menu bar did) sees the same single event topic:
   ```ts
   await emit("native-ui://menu-action", { id: node.id, checked: node.checked });
   ```

3. **Keyboard support**
   - **Alt** focuses the menu bar (Windows convention).
   - **F10** toggles menu bar focus (Windows convention).
   - **Arrow keys** navigate between top-level items and submenus.
   - **Home/End** jump to first/last.
   - **Type-ahead** focuses items by first-letter match.
   - **Esc** dismisses the open submenu and returns focus.
   - **Enter / Space** activates the focused item.

   These are Zag.js's defaults; we just wire them up.

4. **CSS skin** in `chrome.css`:
   ```css
   .nui-menubar {
     display: flex;
     padding: 0 var(--nui-space-2);
     height: var(--nui-titlebar-height);
     -webkit-app-region: no-drag;
   }
   .nui-menubar[data-platform="windows"] .nui-menubar__item {
     padding: 0 var(--nui-space-3);
     line-height: var(--nui-titlebar-height);
     color: var(--nui-color-fg);
     border: none; background: transparent;
   }
   .nui-menubar[data-platform="windows"] .nui-menubar__item[data-state="open"],
   .nui-menubar[data-platform="windows"] .nui-menubar__item[data-state="hover"] {
     background: rgba(0,0,0,0.05);
   }
   /* Adwaita-flavored skin for data-platform="linux" */
   ```

5. **Submenu rendering**
   Use Floating UI's `useFloating` hook for positioning, with placement `bottom-start`. The submenu `<ul>` has `role="menu"`, items have `role="menuitem"` (or `menuitemcheckbox` for `<Check>`).

6. **Public exports**
   ```ts
   // packages/react/src/index.ts
   export { MenuBar } from "./chrome/MenuBar";
   export { MenuSchemaProvider, useMenuSchema } from "./providers/MenuSchemaProvider";
   ```

7. **Kitchen-sink integration**
   The kitchen-sink ([task 19](./19-kitchen-sink-example.md)) wraps `<App>` in `<MenuSchemaProvider schema={...}>` and renders `<MenuBar />` in the `<Titlebar>` slot on Win/Linux only.

8. **Tests**
   - Vitest Browser Mode test: `<MenuBar>` returns `null` on macOS.
   - Vitest Browser Mode test: `<MenuBar>` returns `null` in `chrome: 'native'`.
   - Vitest Browser Mode test: arrow-key navigation moves focus between top-level items.
   - Vitest Browser Mode test: type-ahead focuses item starting with typed char.
   - Vitest Browser Mode test: Esc closes open submenu.
   - Playwright a11y: `MenuBar` `ariaSnapshot` matches expected `menubar` → `menuitem` → `menu` → `menuitem` tree.

## Acceptance criteria

- [ ] On Windows in `chrome: 'custom'`, `<MenuBar>` renders the schema.
- [ ] On Linux GNOME in `chrome: 'custom'`, `<MenuBar>` renders.
- [ ] On macOS, `<MenuBar>` returns `null` regardless of chrome mode.
- [ ] In `chrome: 'native'`, `<MenuBar>` returns `null` regardless of platform.
- [ ] Keyboard nav (arrows, Home/End, type-ahead, Esc, Enter) all work.
- [ ] Selecting a leaf item fires `native-ui://menu-action` with the correct `{ id }`.
- [ ] Selecting a `<Check>` item fires `native-ui://menu-action` with `{ id, checked: <toggled> }` AND the menu reconciler's next call sees the toggled state (single source of truth: schema).
- [ ] axe-core passes on the MenuBar.
- [ ] `aria-haspopup="menu"` set on top-level items with submenus.
- [ ] No focus trapping bugs (Tab moves out of the menu bar to the next focusable element).

## Out of scope

- Right-click context menus inside the menu bar — out of scope (menu-bar items are top-level only).
- Compact "ellipsis" Adwaita variant — v1.x.
- Icons in menu items — wires through schema but rendering deferred to [task 18](./18-icons-package.md).

## Notes

- Zag.js's `menu` machine handles all the keyboard / focus / submenu open-close logic. We get this nearly for free; the work is just CSS styling per platform.
- The custom HTML menu bar and the OS-native menu bar (where applicable) are *different render paths for the same schema*. This is the [plugin's primary value-add for menus](../design/07-menu-and-tray.md#custom-chrome-menu-bar-winlinux).
- The single-source-of-truth event topic (`native-ui://menu-action`) means consumers don't need to branch their event handlers by platform. Critical for keeping consumer apps simple.
