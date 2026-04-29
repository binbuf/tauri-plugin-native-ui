// SPDX-License-Identifier: MIT OR Apache-2.0

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  Button,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Separator,
} from "react-aria-components";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  EVENTS,
  findMenuNodeById,
  predefinedKindFromActionId,
  type MenuActionPayload,
  type MenuItemNode,
  type MenuSchema,
  type SubmenuNode,
} from "@native-ui/tauri";
import { getChromeMode, getPlatform, getPlatformInfo } from "../bootstrap";
import { useMenuSchema } from "../providers/MenuSchemaProvider";
import { MnemonicLabel } from "./MnemonicLabel";
import { useMnemonics } from "./use-mnemonics";
import { executePredefinedAction, renderMenuNode } from "./MenuItems";

function topLevelSubmenus(schema: MenuSchema): SubmenuNode[] {
  return schema.items.filter(
    (n): n is SubmenuNode => n.type === "submenu",
  );
}

// Special openId value for the Win32-style system (window) menu attached to
// the app-icon trigger. Kept distinct from any schema id so existing hover-
// and click-roving handlers seamlessly switch between system and schema menus.
const SYSTEM_MENU_ID = "__nui_system__";

const SYS = {
  restore:  "system:restore",
  move:     "system:move",
  size:     "system:size",
  minimize: "system:minimize",
  maximize: "system:maximize",
  close:    "system:close",
} as const;

export interface MenuBarProps {
  /**
   * App icon shown at the start of the menu bar (Win32 system-menu trigger).
   * Right-click opens a Restore / Move / Size / Minimize / Maximize / Close
   * menu wired to the Tauri window — matching the Win32 convention where the
   * system menu is a context menu, not a hover-roving menubar item. Hover
   * and left-click intentionally do nothing. Omit to hide the icon entirely.
   * Supply an `<img>` or `<svg>` sized for ~16px; the button reserves the
   * titlebar height as its hit-target.
   */
  icon?: ReactNode;
  /** Used as the system-menu trigger's accessible name (e.g. "Notes"). */
  appName?: string;
}

interface ParsedAccelerator {
  id: string;
  mainKey: string;     // lowercase final key (e.g. "n", "s", "f4")
  ctrl: boolean;       // matches ctrlKey || metaKey (Cmd+ → Ctrl+ on Win/Linux)
  shift: boolean;
  alt: boolean;
}

function collectAccelerators(items: MenuItemNode[]): ParsedAccelerator[] {
  const out: ParsedAccelerator[] = [];
  for (const node of items) {
    if (node.type === "submenu") {
      out.push(...collectAccelerators(node.items));
      continue;
    }
    if ((node.type !== "item" && node.type !== "check") || !node.accelerator) {
      continue;
    }
    const tokens = node.accelerator.split("+").map((t) => t.trim());
    if (tokens.length === 0) continue;
    const mainKey = tokens[tokens.length - 1]!.toLowerCase();
    const mods = new Set(tokens.slice(0, -1).map((t) => t.toLowerCase()));
    out.push({
      id: node.id,
      mainKey,
      ctrl: mods.has("ctrl") || mods.has("control") || mods.has("cmd"),
      shift: mods.has("shift"),
      alt: mods.has("alt"),
    });
  }
  return out;
}


/**
 * Custom-chrome HTML menu bar (Win / Linux non-GNOME-shell). Reads the
 * shared `MenuSchema` and renders the same tree the Rust reconciler is
 * driving for native menu surfaces. Returns `null` on platforms where
 * the OS or DE owns the menu (macOS, Linux with `globalMenuAvailable`)
 * and in `chrome: 'native'`.
 */
export function MenuBar({ icon, appName }: MenuBarProps = {}) {
  // Always call hooks before early returns so order is stable.
  useMnemonics();
  const schema = useMenuSchema();

  const chrome = getChromeMode();
  const platform = getPlatform();
  const info = getPlatformInfo();
  const globalMenu = info?.globalMenuAvailable === true;

  const submenus = useMemo(
    () => (schema ? topLevelSubmenus(schema) : []),
    [schema],
  );

  const [openId, setOpenId] = useState<string | null>(null);
  const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const appIconRef = useRef<HTMLButtonElement | null>(null);

  // Mirrors the Tauri window's maximized state so Restore vs Maximize and
  // Move / Size can be greyed-out the way Win32 does in its real system menu.
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (chrome !== "custom") return;
    if (icon === undefined) return;
    if (platform === "macos") return;
    const win = getCurrentWebviewWindow();
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    win.isMaximized().then((m) => { if (!cancelled) setMaximized(m); }).catch(() => {});
    win.onResized(() => {
      win.isMaximized().then((m) => { if (!cancelled) setMaximized(m); }).catch(() => {});
    }).then((un) => { if (cancelled) un(); else unlisten = un; }).catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [chrome, platform, icon]);

  const handleSystemAction = useCallback(async (key: string) => {
    setOpenId(null);
    const win = getCurrentWebviewWindow();
    try {
      switch (key) {
        case SYS.restore:  await win.unmaximize(); return;
        case SYS.move:     await win.startDragging(); return;
        // Win32 "Size" lets the user pick a direction with arrow keys; Tauri
        // requires an initial direction, so seed with SouthEast and let the
        // user resize from there. Closest single-call approximation available.
        case SYS.size:     await win.startResizeDragging("SouthEast"); return;
        case SYS.minimize: await win.minimize(); return;
        case SYS.maximize: await win.maximize(); return;
        case SYS.close:    await win.close(); return;
      }
    } catch (err) {
      console.error("[native-ui] system menu action failed:", err);
    }
  }, []);

  const handleAction = useCallback(
    (id: string) => {
      setOpenId(null);

      // Predefined items synthesized by `MenuItems.renderMenuNode` carry a
      // reserved id prefix. Run their default action (clipboard/window call)
      // and emit `native-ui://menu-action` so consumers can intercept.
      const predefinedKind = predefinedKindFromActionId(id);
      if (predefinedKind !== null) {
        void executePredefinedAction(predefinedKind);
        emit(EVENTS.menuAction, { id }).catch((err) => {
          console.error("[native-ui] emit menu-action failed:", err);
        });
        return;
      }

      if (!schema) return;
      const node = findMenuNodeById(schema, id);
      if (!node) return;
      const payload: MenuActionPayload =
        node.type === "check"
          ? { id, checked: !(node.checked ?? false) }
          : { id };
      emit(EVENTS.menuAction, payload).catch((err) => {
        console.error("[native-ui] emit menu-action failed:", err);
      });
    },
    [schema],
  );

  const focusTrigger = useCallback((id: string) => {
    const el = triggerRefs.current.get(id);
    if (el) el.focus();
  }, []);

  const moveFocus = useCallback(
    (currentId: string, direction: -1 | 1) => {
      if (submenus.length === 0) return;
      const idx = submenus.findIndex((s) => s.id === currentId);
      if (idx === -1) return;
      const next = (idx + direction + submenus.length) % submenus.length;
      const nextId = submenus[next]!.id;
      focusTrigger(nextId);
      // Swap which menu is open if any was open already.
      if (openId !== null) setOpenId(nextId);
    },
    [submenus, openId, focusTrigger],
  );

  // Alt+letter mnemonic activation (Windows only).
  useEffect(() => {
    if (platform !== "windows") return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const ch = e.key.toLowerCase();
      const match = submenus.find(
        (s) => s.mnemonic && s.mnemonic.toLowerCase() === ch,
      );
      if (!match) return;
      e.preventDefault();
      focusTrigger(match.id);
      setOpenId(match.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [platform, submenus, focusTrigger]);

  // F10 focuses the menubar (Win/Linux convention). Does not open a menu —
  // matches Win32 / GTK behavior where F10 just moves focus.
  useEffect(() => {
    if (platform === "macos") return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "F10") return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (submenus.length === 0) return;
      e.preventDefault();
      focusTrigger(submenus[0]!.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [platform, submenus, focusTrigger]);

  // Global accelerator interception. Walks the schema for `item` / `check`
  // accelerator strings (predefined kinds carry browser-native semantics and
  // are intentionally NOT intercepted — Ctrl+C in a textarea must still copy).
  // On match, fires the same `handleAction` path as a click.
  useEffect(() => {
    if (chrome !== "custom") return;
    if (!schema) return;
    const accelerators = collectAccelerators(schema.items);
    if (accelerators.length === 0) return;

    const onKey = (e: globalThis.KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      for (const m of accelerators) {
        if (k !== m.mainKey) continue;
        if (ctrlOrMeta !== m.ctrl) continue;
        if (e.shiftKey !== m.shift) continue;
        if (e.altKey !== m.alt) continue;
        e.preventDefault();
        handleAction(m.id);
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chrome, schema, handleAction]);

  // Defensive dismissal: react-aria's <Popover isNonModal> normally handles
  // Escape and click-outside, but the multi-trigger menubar pattern + Tauri
  // webview surface have proven unreliable in practice (Esc sometimes doesn't
  // reach the Menu, and clicks on body/sibling siblings don't always fire
  // useInteractOutside). These listeners guarantee both behaviors regardless.
  useEffect(() => {
    if (openId === null) return;
    const currentId = openId;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpenId(null);
      triggerRefs.current.get(currentId)?.focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-nui-menubar]")) return;
      if (target.closest("[data-nui-menu-popover]")) return;
      setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [openId]);

  if (chrome !== "custom") return null;
  if (platform === "macos") return null;
  if (platform === "linux" && globalMenu) return null;
  if (!schema) return null;

  return (
    <div
      role="menubar"
      aria-label="Application menu"
      aria-orientation="horizontal"
      className="nui-menubar"
      data-nui-menubar=""
      data-platform={platform}
      tabIndex={0}
      onKeyDown={(e: ReactKeyboardEvent<HTMLDivElement>) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          if (submenus[0]) focusTrigger(submenus[0].id);
          return;
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          const last = submenus[submenus.length - 1];
          if (last) focusTrigger(last.id);
          return;
        }
        if (e.key.length === 1 && e.key !== " ") {
          const ch = e.key.toLowerCase();
          const match = submenus.find((s) => s.label.toLowerCase().startsWith(ch));
          if (match) {
            e.preventDefault();
            focusTrigger(match.id);
          }
        }
      }}
    >
      {icon !== undefined && (
        <>
          {/* App-icon button: Win32-style system menu opener. Right-click only —
            * a regular HTML button (not react-aria's <Button>) so we don't
            * inherit MenuTrigger's open-on-press behavior. Hover does nothing,
            * left-click does nothing; the system menu is a context menu, not
            * a hover-roving menubar item. */}
          <button
            ref={(el) => {
              appIconRef.current = el;
              if (el) triggerRefs.current.set(SYSTEM_MENU_ID, el);
              else triggerRefs.current.delete(SYSTEM_MENU_ID);
            }}
            type="button"
            className="nui-menubar__app-icon"
            aria-label={appName ? `${appName} system menu` : "System menu"}
            aria-haspopup="menu"
            aria-expanded={openId === SYSTEM_MENU_ID || undefined}
            data-nui-menu-item-id={SYSTEM_MENU_ID}
            onContextMenu={(e) => {
              e.preventDefault();
              setOpenId(SYSTEM_MENU_ID);
            }}
          >
            {icon}
          </button>
          <Popover
            triggerRef={appIconRef}
            isOpen={openId === SYSTEM_MENU_ID}
            onOpenChange={(next) => {
              if (!next) setOpenId(null);
            }}
            className="nui-menu-popover"
            data-nui-menu-popover=""
            isNonModal
            offset={0}
            shouldCloseOnInteractOutside={(el) =>
              !el.closest("[data-nui-menubar]")
            }
          >
            <Menu
              className="nui-menu-popup"
              onAction={(key) => void handleSystemAction(String(key))}
              autoFocus="first"
              disabledKeys={
                maximized
                  ? [SYS.maximize, SYS.move, SYS.size]
                  : [SYS.restore]
              }
            >
              <MenuItem id={SYS.restore} className="nui-menuitem" textValue="Restore">
                <span className="nui-menuitem__icon-slot" aria-hidden="true" />
                <span className="nui-menuitem__label">Restore</span>
              </MenuItem>
              <MenuItem id={SYS.move} className="nui-menuitem" textValue="Move">
                <span className="nui-menuitem__icon-slot" aria-hidden="true" />
                <span className="nui-menuitem__label">Move</span>
              </MenuItem>
              <MenuItem id={SYS.size} className="nui-menuitem" textValue="Size">
                <span className="nui-menuitem__icon-slot" aria-hidden="true" />
                <span className="nui-menuitem__label">Size</span>
              </MenuItem>
              <MenuItem id={SYS.minimize} className="nui-menuitem" textValue="Minimize">
                <span className="nui-menuitem__icon-slot" aria-hidden="true" />
                <span className="nui-menuitem__label">Minimize</span>
              </MenuItem>
              <MenuItem id={SYS.maximize} className="nui-menuitem" textValue="Maximize">
                <span className="nui-menuitem__icon-slot" aria-hidden="true" />
                <span className="nui-menuitem__label">Maximize</span>
              </MenuItem>
              <Separator className="nui-menu-separator" />
              <MenuItem id={SYS.close} className="nui-menuitem" textValue="Close">
                <span className="nui-menuitem__icon-slot" aria-hidden="true" />
                <span className="nui-menuitem__label">Close</span>
                <span className="nui-menuitem__accelerator">Alt+F4</span>
              </MenuItem>
            </Menu>
          </Popover>
        </>
      )}
      {submenus.map((node) => {
        const isOpen = openId === node.id;
        return (
          <MenuTrigger
            key={node.id}
            isOpen={isOpen}
            onOpenChange={(next) => setOpenId(next ? node.id : null)}
          >
            <Button
              ref={(el) => {
                if (el) triggerRefs.current.set(node.id, el);
                else triggerRefs.current.delete(node.id);
              }}
              className="nui-menubar__item"
              isDisabled={node.enabled === false}
              aria-haspopup="menu"
              data-mnemonic={node.mnemonic ?? undefined}
              data-nui-menu-item-id={node.id}
              onPointerEnter={() => {
                // Hover-to-open roving: only switch when a sibling is already open.
                if (openId !== null && openId !== node.id) {
                  setOpenId(node.id);
                }
              }}
              onKeyDown={(e: ReactKeyboardEvent<HTMLButtonElement>) => {
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  moveFocus(node.id, 1);
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  moveFocus(node.id, -1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  if (submenus[0]) {
                    focusTrigger(submenus[0].id);
                    if (openId !== null) setOpenId(submenus[0].id);
                  }
                } else if (e.key === "End") {
                  e.preventDefault();
                  const last = submenus[submenus.length - 1];
                  if (last) {
                    focusTrigger(last.id);
                    if (openId !== null) setOpenId(last.id);
                  }
                }
              }}
            >
              <MnemonicLabel
                label={node.label}
                {...(node.mnemonic !== undefined ? { mnemonic: node.mnemonic } : {})}
              />
            </Button>
            <Popover
              className="nui-menu-popover"
              data-nui-menu-popover=""
              isNonModal
              offset={0}
              shouldCloseOnInteractOutside={(el) =>
                !el.closest("[data-nui-menubar]")
              }
            >
              <Menu
                className="nui-menu-popup"
                onAction={(key) => handleAction(String(key))}
              >
                {node.items.map((child) => renderMenuNode(child))}
              </Menu>
            </Popover>
          </MenuTrigger>
        );
      })}
    </div>
  );
}
