---
status: completed
phase: menu-tray
depends-on: ["13", "15"]
implements:
  - ../design/07-menu-and-tray.md
  - ../design/06-chrome-modes.md
---

> Implementation note: react-aria-components 1.x does not ship a `Menubar`
> primitive (only `Menu`, `MenuTrigger`, `SubmenuTrigger`, `Popover`). The
> `<MenuBar>` therefore composes a custom container with `role="menubar"`
> and one controlled `MenuTrigger` per top-level submenu. Hover-to-open
> roving and arrow-key navigation between top-level items are wired by
> `<MenuBar>` itself; everything below the trigger (popover positioning,
> safety triangle, type-ahead, ArrowDown-to-open, nested submenu hover
> delay) is delegated to react-aria-components.
>
> The JS-side menu types and `menuApplyDeclarative` invocation that this
> task imports were front-loaded into `packages/tauri-bindings/src/menu.ts`
> here (task 15 step 7). The Rust reconciler that satisfies that IPC call
> still lands in task 15.

# 16 — Custom-chrome menu bar (Win/Linux)

## Goal

Render the `<MenuBar>` React component that displays the same `MenuSchema` as a fully native-feeling HTML menu bar in `chrome: 'custom'` mode on Windows and Linux. Behaviors required: hover-to-open roving, mnemonic (Alt+Letter) activation, accelerator display, submenu hover delay with mouse safety triangle, check/icon slot, disabled state, full keyboard navigation. Returns `null` on macOS, on Linux when `globalMenuAvailable = true`, and in `chrome: 'native'`.

## Behavior library

Zag.js does not have a `menubar` machine — its `menu` machine covers a single menu but not the cross-trigger hover coordination a menubar requires. We use **`react-aria-components`** (`Menubar`, `MenuTrigger`, `Menu`, `Submenu`, `MenuItem`, `MenuSection`, `Header`, `Separator`) as the behavior layer. This is the explicitly listed React adapter fallback in [10-components.md](../design/10-components.md#behavior-layer) and provides all required behaviors (hover-to-open, keyboard nav, mnemonics, ARIA, safety triangle) out of the box.

Add to `packages/react/package.json`:
```json
"react-aria-components": "^1.5"
```

## Steps

1. **`MenuSchemaProvider`**

   The schema must be readable by the Rust reconciler ([task 15](./15-menu-reconciler.md)) AND by `<MenuBar>`. Store in React context.

   `packages/react/src/providers/MenuSchemaProvider.tsx`:
   ```tsx
   import { createContext, useContext, useEffect } from "react";
   import { menuApplyDeclarative, type MenuSchema } from "@native-ui/tauri";

   const MenuSchemaContext = createContext<MenuSchema | null>(null);

   export function MenuSchemaProvider({ schema, children }: {
     schema: MenuSchema;
     children: React.ReactNode;
   }) {
     useEffect(() => {
       menuApplyDeclarative(schema).catch(console.error);
     }, [JSON.stringify(schema)]);
     return <MenuSchemaContext.Provider value={schema}>{children}</MenuSchemaContext.Provider>;
   }

   export const useMenuSchema = (): MenuSchema | null => useContext(MenuSchemaContext);
   ```

2. **`<MenuBar>` shell — null guards and react-aria wiring**

   `packages/react/src/chrome/MenuBar.tsx`:
   ```tsx
   import { Menubar, MenuTrigger, Menu, MenuItem, Submenu,
            MenuSection, Separator } from "react-aria-components";
   import { emit } from "@tauri-apps/api/event";
   import { getChromeMode, getPlatform, getPlatformInfo } from "../bootstrap";
   import { useMenuSchema } from "../providers/MenuSchemaProvider";
   import type { MenuItemNode, SubmenuNode, ItemNode, CheckItemNode } from "@native-ui/tauri";

   export function MenuBar() {
     if (getChromeMode() !== "custom") return null;
     const platform = getPlatform();
     if (platform === "macos") return null;
     if (platform === "linux" && getPlatformInfo().globalMenuAvailable === true) return null;

     const schema = useMenuSchema();
     if (!schema) return null;

     return (
       <Menubar className="nui-menubar" data-platform={platform} aria-label="Application menu">
         {schema.items.map(node =>
           node.type === "submenu" ? (
             <MenuTrigger key={node.id}>
               <button className="nui-menubar__item">
                 <MnemonicLabel label={node.label} mnemonic={node.mnemonic} />
               </button>
               <Menu
                 className="nui-menu-popup"
                 onAction={id => handleAction(id as string, schema)}
               >
                 {node.items.map(child => renderNode(child))}
               </Menu>
             </MenuTrigger>
           ) : null
         )}
       </Menubar>
     );
   }

   function handleAction(id: string, schema: MenuSchema) {
     const node = findNodeById(schema, id);
     if (!node || node.type === "separator" || node.type === "predefined") return;
     const checked = node.type === "check" ? !node.checked : undefined;
     emit("native-ui://menu-action", { id, ...(checked !== undefined && { checked }) });
   }
   ```

3. **Hover-to-open (roving)**

   react-aria-components' `Menubar` implements the ARIA `menubar` pattern including hover-to-open by default: when any menu is open and the user hovers over a sibling `MenuTrigger`, it immediately opens the new menu and closes the previous one. No additional code is needed beyond using `Menubar` as the container (not a plain `<nav>`).

   Do NOT replace `Menubar` with a plain `<nav role="menubar">` — that would lose the hover coordination entirely.

4. **Mnemonics (Alt+Letter) — Windows only**

   `packages/react/src/chrome/MnemonicLabel.tsx`:
   ```tsx
   export function MnemonicLabel({ label, mnemonic }: { label: string; mnemonic?: string }) {
     if (!mnemonic) return <>{label}</>;
     const idx = label.toLowerCase().indexOf(mnemonic.toLowerCase());
     if (idx === -1) return <>{label}</>;
     return (
       <>
         {label.slice(0, idx)}
         <u className="nui-mnemonic">{label[idx]}</u>
         {label.slice(idx + 1)}
       </>
     );
   }
   ```

   Global mnemonic visibility controller (`packages/react/src/chrome/useMnemonics.ts`):
   ```ts
   import { useEffect } from "react";
   import { getPlatform } from "../bootstrap";

   export function useMnemonics() {
     useEffect(() => {
       if (getPlatform() !== "windows") return;
       const show = () => document.documentElement.dataset.menuMnemonicsVisible = "";
       const hide = () => delete document.documentElement.dataset.menuMnemonicsVisible;
       window.addEventListener("keydown", e => { if (e.key === "Alt") show(); });
       window.addEventListener("keyup",   e => { if (e.key === "Alt") hide(); });
       window.addEventListener("blur",    hide);
       return () => { /* cleanup */ };
     }, []);
   }
   ```

   Call `useMnemonics()` inside `<MenuBar>` (Windows only). Alt+Letter activation: react-aria-components `Menubar` supports keyboard shortcuts for trigger buttons natively via the `<MenuTrigger>` keyboard handler — the mnemonic letter key opens the matching trigger when the menubar is focused. Wire up by setting a `data-key` or using react-aria's `useMenuTrigger` keyboard handler to match against the `mnemonic` field.

5. **Popup menu items — accelerators, check state, icon slot, disabled**

   `packages/react/src/chrome/MenuItems.tsx`:
   ```tsx
   function renderNode(node: MenuItemNode): React.ReactNode {
     switch (node.type) {
       case "separator":
         return <Separator key={Math.random()} className="nui-menu-separator" />;

       case "submenu":
         return (
           <Submenu key={node.id} trigger={
             <MenuItem className="nui-menuitem nui-menuitem--submenu">
               <span className="nui-menuitem__icon-slot" aria-hidden />
               <span className="nui-menuitem__label">{node.label}</span>
               <span className="nui-menuitem__arrow" aria-hidden>▶</span>
             </MenuItem>
           }>
             <Menu className="nui-menu-popup">
               {node.items.map(child => renderNode(child))}
             </Menu>
           </Submenu>
         );

       case "check":
         return (
           <MenuItem key={node.id} id={node.id}
             className="nui-menuitem"
             isDisabled={node.enabled === false}
             aria-checked={node.checked ?? false}
             role="menuitemcheckbox"
           >
             <span className="nui-menuitem__icon-slot" aria-hidden>
               {node.checked ? "✓" : ""}
             </span>
             <span className="nui-menuitem__label">{node.label}</span>
             <span className="nui-menuitem__accelerator">{formatAccelerator(node.accelerator)}</span>
           </MenuItem>
         );

       case "item":
       case "icon-item":
         return (
           <MenuItem key={node.id} id={node.id}
             className="nui-menuitem"
             isDisabled={node.enabled === false}
           >
             {/* icon slot — empty span preserves column width until task 18 */}
             <span className="nui-menuitem__icon-slot" aria-hidden />
             <span className="nui-menuitem__label">{node.label}</span>
             <span className="nui-menuitem__accelerator">{formatAccelerator(node.accelerator)}</span>
           </MenuItem>
         );

       default:
         return null;
     }
   }

   function formatAccelerator(raw?: string): string {
     if (!raw) return "";
     // Cmd → Ctrl on Win/Linux (macOS never reaches <MenuBar>)
     return raw.replace(/Cmd\+/g, "Ctrl+");
   }
   ```

   **Icon slot rule**: icon and checkmark share the same leading column. An item may have one or the other, never both. The column is always `var(--nui-menuitem-icon-width)` wide (24px default) so labels don't shift.

6. **Submenu hover delay and mouse safety triangle**

   react-aria-components' `Submenu` uses Floating UI internally and enables `safePolygon` hover intent by default — this provides the safety triangle behavior. The hover delay before a nested submenu opens defaults to 300 ms (Floating UI's `useHover` `delay.open: 300`). No additional configuration needed unless the default delay needs tuning (expose a `--nui-submenu-hover-delay` CSS variable that a future JS layer can read).

7. **CSS skin**

   `packages/react/src/chrome/menubar.css`:
   ```css
   /* ── Menubar strip ─────────────────────────────────────── */
   .nui-menubar {
     display: flex;
     align-items: stretch;
     padding: 0 var(--nui-space-1);
     height: var(--nui-titlebar-height);
     -webkit-app-region: no-drag;
   }

   /* Top-level trigger buttons */
   .nui-menubar__item {
     padding: 0 var(--nui-space-3);
     height: 100%;
     border: none;
     background: transparent;
     color: var(--nui-color-fg);
     cursor: default;
     border-radius: var(--nui-radius-sm);
   }
   .nui-menubar__item[data-hovered],
   .nui-menubar__item[data-focused] {
     background: var(--nui-color-subtle-hover);
   }
   .nui-menubar__item[data-pressed],
   .nui-menubar__item[aria-expanded="true"] {
     background: var(--nui-color-subtle-active);
   }
   .nui-menubar__item:focus-visible {
     outline: 2px solid var(--nui-color-focus-ring);
     outline-offset: -2px;
   }

   /* Mnemonic underline (Windows-only) — hidden by default */
   .nui-mnemonic { text-decoration: none; }
   :root[data-menu-mnemonics-visible] .nui-mnemonic { text-decoration: underline; }

   /* ── Popup panel ───────────────────────────────────────── */
   .nui-menu-popup {
     min-width: 180px;
     padding: var(--nui-space-1) 0;
     background: var(--nui-color-surface-overlay);
     border: 1px solid var(--nui-color-border);
     border-radius: var(--nui-radius-md);
     box-shadow: var(--nui-shadow-md);
     outline: none;
   }

   /* ── Menu items ─────────────────────────────────────────── */
   .nui-menuitem {
     display: flex;
     align-items: center;
     gap: var(--nui-space-2);
     padding: var(--nui-space-1) var(--nui-space-3);
     cursor: default;
     border-radius: 0;
     outline: none;
   }
   .nui-menuitem[data-hovered],
   .nui-menuitem[data-focused] {
     background: var(--nui-color-accent);
     color: var(--nui-color-accent-fg);
   }
   .nui-menuitem[data-disabled] {
     opacity: var(--nui-disabled-opacity);
     pointer-events: none;
   }

   /* Fixed-width icon/check column — items align regardless of whether icon is present */
   .nui-menuitem__icon-slot {
     display: inline-flex;
     align-items: center;
     justify-content: center;
     width: var(--nui-menuitem-icon-width, 20px);
     flex-shrink: 0;
   }

   .nui-menuitem__label { flex: 1; }

   .nui-menuitem__accelerator {
     color: var(--nui-color-fg-muted);
     font-size: var(--nui-text-sm);
     margin-left: var(--nui-space-8);
     flex-shrink: 0;
   }

   /* Submenu arrow */
   .nui-menuitem--submenu .nui-menuitem__arrow {
     margin-left: auto;
     color: var(--nui-color-fg-muted);
   }

   /* Separator */
   .nui-menu-separator {
     height: 1px;
     background: var(--nui-color-border);
     margin: var(--nui-space-1) 0;
   }

   /* ── Platform overrides ─────────────────────────────────── */
   /* Windows 11 Fluent: sharper corners, lighter hover */
   [data-platform="windows"] .nui-menu-popup {
     border-radius: var(--nui-radius-lg);         /* 8px Win 11 */
     box-shadow: var(--nui-shadow-lg);
   }

   /* Linux Adwaita */
   [data-platform="linux"] .nui-menu-popup {
     border-radius: var(--nui-radius-md);          /* 12px Adwaita */
   }
   [data-platform="linux"] .nui-menuitem[data-hovered],
   [data-platform="linux"] .nui-menuitem[data-focused] {
     background: var(--nui-accent-blue);           /* Adwaita accent */
     border-radius: var(--nui-radius-sm);
   }

   /* High contrast (forced-colors) */
   @media (forced-colors: active) {
     .nui-menuitem[data-hovered],
     .nui-menuitem[data-focused] {
       background: Highlight;
       color: HighlightText;
       forced-color-adjust: none;
     }
     .nui-menuitem__accelerator { color: CanvasText; }
     .nui-menu-popup { border-color: ButtonText; }
   }
   ```

8. **Public exports**
   ```ts
   // packages/react/src/index.ts
   export { MenuBar } from "./chrome/MenuBar";
   export { MenuSchemaProvider, useMenuSchema } from "./providers/MenuSchemaProvider";
   ```

9. **Kitchen-sink integration**

   The kitchen-sink ([task 19](./19-kitchen-sink-example.md)) wraps `<App>` in `<MenuSchemaProvider schema={...}>` and renders `<MenuBar />` in the `<Titlebar>` slot. Demonstrate:
   - A top-level menu with normal items, a checked item, a disabled item, and a nested submenu.
   - Accelerator strings on several items.
   - Mnemonic characters on top-level labels (Windows screenshot shows underlines on Alt-hold).

10. **Tests**
    - `<MenuBar>` returns `null` on macOS (Vitest Browser Mode).
    - `<MenuBar>` returns `null` in `chrome: 'native'` (Vitest Browser Mode).
    - `<MenuBar>` returns `null` when `globalMenuAvailable = true` on Linux (Vitest Browser Mode).
    - Hovering a second top-level trigger while a menu is open opens the second menu (Playwright).
    - Arrow-key navigation moves focus between top-level items (Playwright).
    - Down arrow on focused top-level item opens its menu and focuses first item (Playwright).
    - Right arrow on a nested submenu trigger opens the nested submenu (Playwright).
    - Left arrow inside a nested submenu closes it and returns focus to the trigger (Playwright).
    - Type-ahead inside an open menu focuses the matching item (Playwright).
    - Esc closes the innermost open submenu (Playwright).
    - Alt keydown makes `.nui-mnemonic` underlines visible (Playwright, Windows only).
    - Alt+F opens the "File" submenu when its mnemonic is `"F"` (Playwright, Windows only).
    - Selecting a leaf item fires `native-ui://menu-action` with the correct `{ id }` (Playwright).
    - Selecting a `CheckItem` fires `{ id, checked: <toggled> }` (Playwright).
    - A disabled item cannot be selected via click or keyboard (Playwright).
    - `ariaSnapshot` matches `menubar → menuitem[haspopup] → menu → menuitem` tree (Playwright).
    - axe-core passes with zero violations (Playwright).
    - Check item renders ✓ when `checked: true`; slot is same width when unchecked (Playwright visual).
    - Accelerator text is right-aligned in popup item (Playwright visual).
    - Moving mouse diagonally from a submenu trigger into a nested submenu does not close it (Playwright — safety triangle).

## Acceptance criteria

- [ ] On Windows in `chrome: 'custom'`, `<MenuBar>` renders the schema.
- [ ] On Linux GNOME in `chrome: 'custom'` with `globalMenuAvailable = false`, `<MenuBar>` renders.
- [ ] On Linux with `globalMenuAvailable = true`, `<MenuBar>` returns `null`.
- [ ] On macOS, `<MenuBar>` returns `null` regardless of chrome mode.
- [ ] In `chrome: 'native'`, `<MenuBar>` returns `null` regardless of platform.
- [ ] Hovering a sibling top-level trigger while any menu is open immediately opens the new menu (hover-to-open roving).
- [ ] Clicking an open top-level trigger closes it (toggle).
- [ ] Hovering top-level items while no menu is open does NOT open any menu.
- [ ] Full keyboard nav works: Left/Right between top-level items, Down to enter, Up/Down within, Right to enter nested, Left to close nested, Home/End, type-ahead, Esc.
- [ ] Alt keydown reveals mnemonic underlines on Windows; Alt keyup hides them.
- [ ] Alt+Letter (Windows) opens the matching top-level submenu.
- [ ] Accelerator text is rendered right-aligned in popup items, with `"Cmd+"` normalized to `"Ctrl+"`.
- [ ] Nested submenus open after ~300 ms hover delay.
- [ ] Mouse safety triangle: moving the cursor diagonally from a nested submenu trigger into the open nested submenu does not close it.
- [ ] `CheckItem` with `checked: true` shows ✓ in the icon slot; with `checked: false` the slot is empty but same width.
- [ ] Icon slot reserves fixed width even when no icon is present.
- [ ] Disabled items are visually dimmed, not activatable via click or keyboard.
- [ ] Selecting a leaf item fires `native-ui://menu-action` with `{ id }`.
- [ ] Selecting a `CheckItem` fires `{ id, checked: <toggled> }`.
- [ ] axe-core passes with zero violations (`wcag2a`, `wcag2aa`).
- [ ] `aria-haspopup="menu"` on top-level triggers with submenus.
- [ ] Tab moves focus out of the menu bar to the next focusable element (no focus trap).
- [ ] `forced-colors: active` (high-contrast mode): focus highlight uses `Highlight`/`HighlightText` system colors.

## Out of scope

- Right-click context menus inside the menu bar — consumers use `Menu.popup()` from `@tauri-apps/api/menu`.
- Compact "ellipsis" Adwaita header-bar variant — v1.x.
- Icon rendering — icon slot layout is reserved; pixel rendering deferred to [task 18](./18-icons-package.md).
- Radio groups (`RadioGroupNode`) — v1 schema extension; the `menuitemradio` role is noted in the design but the node type ships in v1.
- `accelerator: 'auto'` Cmd↔Ctrl mapping — v1 schema extension.

## Notes

- react-aria-components `Menubar` is the right choice here: it is the listed React fallback in `10-components.md`, avoids adding Radix (explicitly excluded), and directly implements the ARIA `menubar` pattern including hover-to-open, keyboard nav, and mnemonic activation.
- The single-source-of-truth event topic (`native-ui://menu-action`) means consumers need zero platform branching in their event handlers.
- Safety triangle is built into react-aria-components via Floating UI's `safePolygon`; no custom polygon math is needed.
