// SPDX-License-Identifier: MIT OR Apache-2.0

// Two-chrome-mode contract — see docs/design/06-chrome-modes.md.
// `native` keeps the OS-decorated window; `custom` opts into the
// frameless + custom-titlebar pipeline.
export type ChromeMode = "native" | "custom";
