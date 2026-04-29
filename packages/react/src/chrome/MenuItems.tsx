// SPDX-License-Identifier: MIT OR Apache-2.0

import {
  Menu,
  MenuItem,
  Popover,
  Separator,
  SubmenuTrigger,
} from "react-aria-components";
import {
  predefinedActionId,
  type MenuItemNode,
  type PredefinedKind,
} from "@native-ui/tauri";
import { Icon } from "@native-ui/icons/react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { type ReactNode } from "react";

/**
 * Default icons rendered for each predefined kind in the leading column. Names
 * resolve via the `@native-ui/icons` registry (system-font on Win/macOS where
 * available, sprite/peer-dep SVG elsewhere). Consumers can still emit raw
 * `predefined` nodes — these defaults light up automatically. Custom `item`
 * nodes get their icon from the schema's `iconName` field instead.
 */
const PREDEFINED_ICON_NAMES: Partial<Record<PredefinedKind, string>> = {
  copy:        "copy",
  cut:         "cut",
  paste:       "paste",
  selectAll:   "select-all",
  undo:        "undo",
  redo:        "redo",
  minimize:    "minimize-window",
  maximize:    "maximize-window",
  fullscreen:  "fullscreen",
  closeWindow: "close-window",
  quit:        "quit",
  about:       "about",
};

let separatorKey = 0;
function nextSeparatorKey(): string {
  separatorKey += 1;
  return `__sep-${separatorKey}`;
}

/**
 * Canonical Win/Linux labels and accelerators for predefined kinds rendered
 * in the custom-chrome HTML menu bar. macOS-only kinds (`hide`, `hideOthers`,
 * `showAll`, `services`, `help`) are absent — the menu bar never renders on
 * macOS. `separator` is handled via the dedicated `<Separator>` branch.
 */
const PREDEFINED_PRESETS: Partial<
  Record<PredefinedKind, { label: string; accelerator?: string }>
> = {
  copy:        { label: "Copy",                accelerator: "Ctrl+C" },
  cut:         { label: "Cut",                 accelerator: "Ctrl+X" },
  paste:       { label: "Paste",               accelerator: "Ctrl+V" },
  selectAll:   { label: "Select All",          accelerator: "Ctrl+A" },
  undo:        { label: "Undo",                accelerator: "Ctrl+Z" },
  redo:        { label: "Redo",                accelerator: "Ctrl+Y" },
  minimize:    { label: "Minimize" },
  maximize:    { label: "Maximize" },
  fullscreen:  { label: "Toggle Full Screen",  accelerator: "F11" },
  closeWindow: { label: "Close",               accelerator: "Ctrl+W" },
  quit:        { label: "Exit",                accelerator: "Alt+F4" },
  about:       { label: "About" },
};

/**
 * Default action invoked when a predefined HTML-menu-bar item is clicked.
 * Window kinds call into `@tauri-apps/api/webviewWindow`; clipboard kinds
 * call `document.execCommand` (still supported by Chromium-based webviews
 * despite deprecation warnings — matches Tauri's native predefined Copy
 * behavior on Windows). `about` has no default action; the consumer routes
 * its synthetic id (`__nui_predefined__:about`).
 */
export async function executePredefinedAction(
  kind: PredefinedKind,
): Promise<void> {
  switch (kind) {
    case "copy":      try { document.execCommand("copy"); }      catch { /* no-op */ } return;
    case "cut":       try { document.execCommand("cut"); }       catch { /* no-op */ } return;
    case "paste":     try { document.execCommand("paste"); }     catch { /* no-op */ } return;
    case "selectAll": try { document.execCommand("selectAll"); } catch { /* no-op */ } return;
    case "undo":      try { document.execCommand("undo"); }      catch { /* no-op */ } return;
    case "redo":      try { document.execCommand("redo"); }      catch { /* no-op */ } return;
    case "minimize":  await getCurrentWebviewWindow().minimize(); return;
    case "maximize":  await getCurrentWebviewWindow().toggleMaximize(); return;
    case "fullscreen": {
      const win = getCurrentWebviewWindow();
      const cur = await win.isFullscreen();
      await win.setFullscreen(!cur);
      return;
    }
    case "closeWindow":
    case "quit":      await getCurrentWebviewWindow().close(); return;
    case "about":
    case "separator":
    case "hide":
    case "hideOthers":
    case "showAll":
    case "services":
    case "help":      return;
  }
}

/**
 * Render a single `MenuItemNode` as a react-aria-components `MenuItem`,
 * `Separator`, or nested `SubmenuTrigger`. Predefined kinds become concrete
 * items in the HTML menu bar — Tauri's native menu owns them too, but in
 * `chrome: 'custom'` mode the OS does not draw a window menu, so the plugin
 * mirrors them itself. macOS-only kinds (`hide`/`services`/etc.) return
 * `null` because the menu bar never renders on macOS.
 */
export function renderMenuNode(node: MenuItemNode): ReactNode {
  switch (node.type) {
    case "separator":
      return (
        <Separator key={nextSeparatorKey()} className="nui-menu-separator" />
      );

    case "predefined": {
      const kind = node.kind;
      if (kind === "separator") {
        return (
          <Separator key={nextSeparatorKey()} className="nui-menu-separator" />
        );
      }
      const preset = PREDEFINED_PRESETS[kind];
      if (!preset) return null;
      const iconName = PREDEFINED_ICON_NAMES[kind];
      return (
        <MenuItem
          key={kind}
          id={predefinedActionId(kind)}
          className="nui-menuitem"
          textValue={preset.label}
        >
          <span className="nui-menuitem__icon-slot" aria-hidden="true">
            {iconName ? <Icon name={iconName} size={16} /> : null}
          </span>
          <span className="nui-menuitem__label">{preset.label}</span>
          <span className="nui-menuitem__accelerator">
            {formatAccelerator(preset.accelerator)}
          </span>
        </MenuItem>
      );
    }

    case "submenu":
      return (
        <SubmenuTrigger key={node.id}>
          <MenuItem
            id={node.id}
            className="nui-menuitem nui-menuitem--submenu"
            isDisabled={node.enabled === false}
            textValue={node.label}
          >
            <span className="nui-menuitem__icon-slot" aria-hidden="true" />
            <span className="nui-menuitem__label">{node.label}</span>
            <span className="nui-menuitem__arrow" aria-hidden="true">
              {"▶"}
            </span>
          </MenuItem>
          <Popover className="nui-menu-popover">
            <Menu className="nui-menu-popup">
              {node.items.map((child) => renderMenuNode(child))}
            </Menu>
          </Popover>
        </SubmenuTrigger>
      );

    case "check":
      return (
        <MenuItem
          key={node.id}
          id={node.id}
          className="nui-menuitem"
          isDisabled={node.enabled === false}
          data-checked={node.checked ? "true" : "false"}
          textValue={node.label}
        >
          <span className="nui-menuitem__icon-slot" aria-hidden="true">
            {node.checked ? "✓" : ""}
          </span>
          <span className="nui-menuitem__label">{node.label}</span>
          <span className="nui-menuitem__accelerator">
            {formatAccelerator(node.accelerator)}
          </span>
        </MenuItem>
      );

    case "item":
      return (
        <MenuItem
          key={node.id}
          id={node.id}
          className="nui-menuitem"
          isDisabled={node.enabled === false}
          textValue={node.label}
        >
          <span className="nui-menuitem__icon-slot" aria-hidden="true">
            {node.iconName ? <Icon name={node.iconName} size={16} /> : null}
          </span>
          <span className="nui-menuitem__label">{node.label}</span>
          <span className="nui-menuitem__accelerator">
            {formatAccelerator(node.accelerator)}
          </span>
        </MenuItem>
      );

    default:
      return null;
  }
}

/**
 * `Cmd+` is the cross-platform accelerator convention from Tauri. Inside the
 * custom-chrome menu bar we only ever render on Windows / Linux, so map it
 * to `Ctrl+` for display. macOS rendering is not our concern (the MenuBar
 * returns null there).
 */
export function formatAccelerator(raw?: string): string {
  if (!raw) return "";
  return raw.replace(/Cmd\+/g, "Ctrl+");
}
