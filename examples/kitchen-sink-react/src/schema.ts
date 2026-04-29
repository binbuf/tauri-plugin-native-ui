import type { MenuSchema } from "@native-ui/tauri";

export const MENU_SCHEMA: MenuSchema = {
  items: [
    {
      type: "submenu",
      id: "file",
      label: "File",
      mnemonic: "F",
      items: [
        { type: "item", id: "file-new", label: "New", accelerator: "Cmd+N", iconName: "new-file" },
        { type: "separator" },
        { type: "predefined", kind: "closeWindow" },
        { type: "predefined", kind: "quit" },
      ],
    },
    {
      type: "submenu",
      id: "edit",
      label: "Edit",
      mnemonic: "E",
      items: [
        { type: "predefined", kind: "undo" },
        { type: "predefined", kind: "redo" },
        { type: "separator" },
        { type: "predefined", kind: "cut" },
        { type: "predefined", kind: "copy" },
        { type: "predefined", kind: "paste" },
        { type: "predefined", kind: "selectAll" },
      ],
    },
    {
      type: "submenu",
      id: "view",
      label: "View",
      mnemonic: "V",
      items: [
        { type: "item", id: "view-home",    label: "Home",         iconName: "home" },
        { type: "item", id: "view-theme",   label: "Theme",        iconName: "moon" },
        { type: "item", id: "view-chrome",  label: "Chrome Modes", iconName: "settings" },
        { type: "item", id: "view-tray",    label: "Tray",         iconName: "bell" },
        { type: "item", id: "view-widgets", label: "Widgets",      iconName: "menu" },
        { type: "separator" },
        { type: "item", id: "view-notes",   label: "Notes",        iconName: "file-text" },
      ],
    },
    {
      type: "submenu",
      id: "window",
      label: "Window",
      mnemonic: "W",
      items: [
        { type: "predefined", kind: "minimize" },
        { type: "predefined", kind: "maximize" },
        { type: "predefined", kind: "fullscreen" },
      ],
    },
    {
      type: "submenu",
      id: "help",
      label: "Help",
      mnemonic: "H",
      items: [
        { type: "item", id: "help-check-updates", label: "Check for Updates…", iconName: "download" },
        { type: "separator" },
        { type: "predefined", kind: "about" },
      ],
    },
  ],
};
