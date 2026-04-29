// SPDX-License-Identifier: MIT OR Apache-2.0

import { invoke } from "@tauri-apps/api/core";
import { mapError } from "./errors";

export const MENU_APPLY_DECLARATIVE_COMMAND =
  "plugin:native-ui|menu_apply_declarative";

// Mirrors Rust `PredefinedKind` (`#[serde(rename_all = "camelCase")]`).
export type PredefinedKind =
  | "separator"
  | "copy"
  | "cut"
  | "paste"
  | "selectAll"
  | "undo"
  | "redo"
  | "minimize"
  | "maximize"
  | "fullscreen"
  | "hide"
  | "hideOthers"
  | "showAll"
  | "closeWindow"
  | "quit"
  | "about"
  | "services"
  | "help";

export interface SubmenuNode {
  type: "submenu";
  id: string;
  label: string;
  enabled?: boolean;
  /** Mnemonic letter (Windows). Single character that appears in `label`. */
  mnemonic?: string;
  items: MenuItemNode[];
}

export interface ItemNode {
  type: "item";
  id: string;
  label: string;
  enabled?: boolean;
  accelerator?: string;
  iconName?: string;
}

export interface CheckItemNode {
  type: "check";
  id: string;
  label: string;
  checked?: boolean;
  enabled?: boolean;
  accelerator?: string;
}

export interface PredefinedItemNode {
  type: "predefined";
  kind: PredefinedKind;
}

export interface SeparatorNode {
  type: "separator";
}

export type MenuItemNode =
  | SubmenuNode
  | ItemNode
  | CheckItemNode
  | PredefinedItemNode
  | SeparatorNode;

export interface MenuSchema {
  items: MenuItemNode[];
}

/**
 * Push a declarative menu schema to the Rust reconciler. The reconciler
 * builds the menu on first call, then diffs subsequent calls to apply minimal
 * mutations. Mirrors `menu_apply_declarative` in
 * `crates/tauri-plugin-native-ui/src/commands.rs`.
 */
export async function menuApplyDeclarative(schema: MenuSchema): Promise<void> {
  try {
    return await invoke<void>(MENU_APPLY_DECLARATIVE_COMMAND, { schema });
  } catch (e: unknown) {
    throw mapError(e);
  }
}

/**
 * Reserved namespace prefix for predefined menu items rendered in the
 * custom-chrome HTML menu bar. The bar synthesizes ids like
 * `__nui_predefined__:copy` so consumers subscribing to
 * `native-ui://menu-action` can intercept Cut / Copy / Paste / Quit / About /
 * etc. Never use this prefix in a custom item id.
 */
export const PREDEFINED_ID_PREFIX = "__nui_predefined__";

/** Build the synthetic id used by the HTML menu bar for a predefined kind. */
export function predefinedActionId(kind: PredefinedKind): string {
  return `${PREDEFINED_ID_PREFIX}:${kind}`;
}

/** True if `id` was synthesized for a predefined HTML-menu-bar item. */
export function isPredefinedActionId(id: string): boolean {
  return id.startsWith(`${PREDEFINED_ID_PREFIX}:`);
}

/** Extract the predefined kind from a synthetic id, or null if not predefined. */
export function predefinedKindFromActionId(id: string): PredefinedKind | null {
  if (!isPredefinedActionId(id)) return null;
  return id.slice(PREDEFINED_ID_PREFIX.length + 1) as PredefinedKind;
}

/**
 * Walk a `MenuSchema` and return the first node whose `id` matches.
 * Returns `null` if no match is found. Predefined items and separators are
 * skipped (they have no `id`).
 */
export function findMenuNodeById(
  schema: MenuSchema,
  id: string,
): SubmenuNode | ItemNode | CheckItemNode | null {
  function walk(nodes: MenuItemNode[]): SubmenuNode | ItemNode | CheckItemNode | null {
    for (const node of nodes) {
      switch (node.type) {
        case "submenu":
          if (node.id === id) return node;
          {
            const found = walk(node.items);
            if (found) return found;
          }
          break;
        case "item":
        case "check":
          if (node.id === id) return node;
          break;
        default:
          break;
      }
    }
    return null;
  }
  return walk(schema.items);
}
