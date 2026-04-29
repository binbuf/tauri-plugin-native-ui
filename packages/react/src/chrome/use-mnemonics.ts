// SPDX-License-Identifier: MIT OR Apache-2.0

import { useEffect } from "react";
import { getPlatform } from "../bootstrap";

/**
 * Toggles `:root[data-menu-mnemonics-visible]` while the Alt key is held —
 * Windows-only convention that surfaces the underline under each menu's
 * mnemonic letter. No-op on macOS/Linux. Idempotent across renders.
 */
export function useMnemonics(): void {
  useEffect(() => {
    if (getPlatform() !== "windows") return;
    const root = document.documentElement;
    const show = () => {
      root.dataset["menuMnemonicsVisible"] = "";
    };
    const hide = () => {
      delete root.dataset["menuMnemonicsVisible"];
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Alt") show();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt") hide();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", hide);
      hide();
    };
  }, []);
}
