---
title: Manual test protocols
description: Behaviors that can only be verified on a real desktop session, with the exact reproduction steps each reviewer must follow.
---

Some plugin behaviours can only be verified on a real desktop session — they
depend on system-level signals (theme toggle, fullscreen transitions, window-
manager events) that are impractical to simulate in a unit-test harness. This
document records the exact steps a contributor should follow before merging a
change that touches one of these areas.

If you add a new task that lands a feature with the same property, append the
manual protocol here so the next reviewer doesn't have to reverse-engineer it.

## macOS — dynamic traffic-light re-positioning (task 12)

Goal: confirm that the close / miniaturize / zoom buttons stay at the
configured inset across every transition that AppKit otherwise resets to
`(0, 0)` (Tauri Issues #14072 and #13790).

**Setup**

1. Build the kitchen-sink example with `chrome: 'custom'`:
   ```bash
   pnpm --filter @native-ui/kitchen-sink tauri dev
   ```
   The example calls `chromeApplyTitlebar({ style: 'overlay', inset: { x: 19, y: 24 } })`
   on bootstrap.
2. Open Activity Monitor or `defaults` so you can flip light/dark mode quickly:
   ```bash
   osascript -e 'tell app "System Events" to tell appearance preferences to set dark mode to not dark mode'
   ```

**Steps**

For each step, the close / miniaturize / zoom buttons must remain at
`(19, 24)` (close-button origin). Use Digital Color Meter or simply *eyeball*
the position relative to the window edge — a snap to `(0, 0)` is unmistakable.

1. **Theme toggle** — run the `osascript` command above. The traffic lights
   must not jump.
2. **Fullscreen exit** — green-zoom into fullscreen, then `^⌘F` back out.
   The buttons must reappear at the configured inset, not at `(0, 0)`.
3. **Resize** — drag any edge of the window to a new size, then release.
   Both during the live drag and after `windowDidEndLiveResize` fires the
   buttons must stay put.
4. **Become-main** — open a second window (any app), click it, then click
   back into the kitchen-sink. The traffic lights must not reset.

**Multi-window**

Open the kitchen-sink's "Settings" window (label `settings`, configured with
`inset: { x: 12, y: 16 }`). Repeat the four checks above. Each window's inset
should be honoured independently.

**Teardown**

Close the windows. Open the macOS Console.app and search for
`tauri-plugin-native-ui`. There should be no `DelegateRegistry`-related
warnings or panics in the log.

## Adding a new manual protocol

Keep each section self-contained: setup, numbered steps, pass criteria. The
reviewer should be able to execute the protocol from this file alone, without
chasing through the task spec.
