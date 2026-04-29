// SPDX-License-Identifier: MIT OR Apache-2.0

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { menuApplyDeclarative, type MenuSchema } from "@native-ui/tauri";
import { getChromeMode, getPlatform, getPlatformInfo } from "../bootstrap";

const MenuSchemaContext = createContext<MenuSchema | null>(null);

export interface MenuSchemaProviderProps {
  schema: MenuSchema;
  children: ReactNode;
}

/**
 * Provides the active `MenuSchema` to descendants and pushes it to the Rust
 * reconciler. Read with `useMenuSchema()` from `<MenuBar>` or any custom UI
 * that needs to render the same tree (search, palette, etc.). The Rust side
 * owns the live `tauri::menu::Menu` for native menu surfaces.
 */
export function MenuSchemaProvider({
  schema,
  children,
}: MenuSchemaProviderProps) {
  // Schema-identity dependency: re-apply when shape changes, ignoring
  // referential equality of the wrapper object.
  const schemaKey = useMemo(() => JSON.stringify(schema), [schema]);

  useEffect(() => {
    // Only push to the OS when the OS is the one that draws the menu. In
    // custom chrome on Win / Linux-without-global-menu, the HTML <MenuBar>
    // owns the menu UX — attaching an OS menu produces a duplicate bar.
    // Mirrors the inverse of the gating in <MenuBar> (chrome/MenuBar.tsx).
    const chrome = getChromeMode();
    const platform = getPlatform();
    const globalMenu = getPlatformInfo()?.globalMenuAvailable === true;
    const osOwnsMenu =
      chrome === "native" ||
      platform === "macos" ||
      (platform === "linux" && globalMenu);
    if (!osOwnsMenu) return;

    menuApplyDeclarative(schema).catch((err) => {
      console.error("[native-ui] menuApplyDeclarative failed:", err);
    });
    // schemaKey is the stable identity; schema is intentionally read at call time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schemaKey]);

  return (
    <MenuSchemaContext.Provider value={schema}>
      {children}
    </MenuSchemaContext.Provider>
  );
}

export const useMenuSchema = (): MenuSchema | null =>
  useContext(MenuSchemaContext);
