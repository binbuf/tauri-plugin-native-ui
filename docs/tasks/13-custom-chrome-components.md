---
status: complete
phase: chrome
depends-on: ["08", "09", "10"]
implements:
  - ../design/06-chrome-modes.md
  - ../design/10-components.md
---

# 13 — Custom-chrome React components

## Goal

Implement the React components that render in `chrome: 'custom'` mode: `<Titlebar>`, `<WindowControls>`, `<TrafficLights>`, `<DragRegion>`. Each returns `null` in `chrome: 'native'` mode. Caption-button click handlers wire to the relevant Tauri window APIs.

## Steps

1. **Package layout**
   ```
   packages/react/src/chrome/
   ├── Titlebar.tsx
   ├── WindowControls.tsx
   ├── TrafficLights.tsx
   ├── DragRegion.tsx
   ├── CaptionButton.tsx       # internal — single-button helper
   ├── chrome.css              # platform-specific styles
   └── use-caption-hover.ts    # subscribes to native-ui://caption-hover
   ```

2. **`<Titlebar>`**
   ```tsx
   // chrome/Titlebar.tsx
   import { type ReactNode } from "react";
   import { getChromeMode, getPlatform } from "../bootstrap";

   export interface TitlebarProps {
     children?: ReactNode;
     className?: string;
   }

   export function Titlebar({ children, className }: TitlebarProps) {
     if (getChromeMode() !== "custom") return null;
     const platform = getPlatform();
     return (
       <header
         role="banner"
         className={`nui-titlebar nui-titlebar--${platform} ${className ?? ""}`}
         data-platform={platform}
       >
         <DragRegion />
         <div className="nui-titlebar__content">{children}</div>
       </header>
     );
   }

   Titlebar.LeftSlot   = ({ children, className }: TitlebarProps) => <div className={`nui-titlebar__slot nui-titlebar__slot--left ${className ?? ""}`}>{children}</div>;
   Titlebar.CenterSlot = ({ children, className }: TitlebarProps) => <div className={`nui-titlebar__slot nui-titlebar__slot--center ${className ?? ""}`}>{children}</div>;
   Titlebar.RightSlot  = ({ children, className }: TitlebarProps) => <div className={`nui-titlebar__slot nui-titlebar__slot--right ${className ?? ""}`}>{children}</div>;
   ```

3. **`<DragRegion>`**
   ```tsx
   export function DragRegion() {
     if (getChromeMode() !== "custom") return null;
     return <div data-tauri-drag-region className="nui-drag-region" aria-hidden="true" />;
   }
   ```
   Issue #9901 workaround per [04-platform-windows.md § trap 5](../design/04-platform-windows.md#eight-specific-windows-traps).

4. **`<WindowControls>`**
   ```tsx
   import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

   const win = getCurrentWebviewWindow();

   export function WindowControls() {
     const platform = getPlatform();
     if (getChromeMode() !== "custom") return null;
     if (platform === "macos") return null; // use <TrafficLights>
     // (Linux KDE check — render null on KDE; out of scope for MVP since Linux is best-effort)

     return (
       <div className="nui-window-controls" data-platform={platform}>
         <CaptionButton kind="min" onClick={() => win.minimize()} />
         <CaptionButton kind="max" onClick={() => win.toggleMaximize()} />
         <CaptionButton kind="close" onClick={() => win.close()} />
       </div>
     );
   }
   ```

5. **`<CaptionButton>`** (internal)
   ```tsx
   import { useCaptionHover } from "./use-caption-hover";

   export function CaptionButton({ kind, onClick }: { kind: "min" | "max" | "close"; onClick: () => void }) {
     const hover = useCaptionHover(kind); // 'idle' | 'hover' | 'pressed' from Rust
     return (
       <button
         type="button"
         aria-label={kind === "min" ? "Minimize" : kind === "max" ? "Maximize" : "Close"}
         className={`nui-caption-button nui-caption-button--${kind}`}
         data-state={hover}
         onClick={onClick}
       >
         <CaptionIcon kind={kind} />
       </button>
     );
   }
   ```

   `useCaptionHover` subscribes to `native-ui://caption-hover` events from [task 14](./14-windows-snap-layouts.md). Until task 14 lands, the hook just tracks DOM `mouseenter`/`mouseleave` and returns `'hover'`/`'idle'` accordingly. Task 14 supersedes the DOM tracking with native event-driven state.

6. **`<TrafficLights>` (macOS)**
   ```tsx
   import { useEffect, useRef } from "react";
   import { chromeApplyTitleBar } from "@native-ui/tauri";

   export interface TrafficLightsProps {
     /** "html" renders three CSS circles (NOT recommended). Default uses the real AppKit buttons positioned by the plugin. */
     variant?: "native" | "html";
     /** Override inset; defaults to { x: 19, y: 24 }. */
     inset?: { x: number; y: number };
   }

   export function TrafficLights({ variant = "native", inset = { x: 19, y: 24 } }: TrafficLightsProps) {
     if (getChromeMode() !== "custom") return null;
     if (getPlatform() !== "macos") return null;

     useEffect(() => {
       chromeApplyTitleBar({ style: "overlay", inset, transparent: true }).catch(console.error);
     }, [inset.x, inset.y]);

     if (variant === "html") {
       return (
         <div className="nui-traffic-lights nui-traffic-lights--html" aria-label="Traffic light controls">
           <button aria-label="Close" className="nui-traffic-light nui-traffic-light--close"  onClick={() => getCurrentWebviewWindow().close()} />
           <button aria-label="Minimize" className="nui-traffic-light nui-traffic-light--min" onClick={() => getCurrentWebviewWindow().minimize()} />
           <button aria-label="Zoom" className="nui-traffic-light nui-traffic-light--zoom"   onClick={() => getCurrentWebviewWindow().toggleMaximize()} />
         </div>
       );
     }

     // 'native' — the real AppKit buttons sit on top, positioned by the plugin's
     // chrome.applyTitleBar call. We render a placeholder div so layout is correct.
     return (
       <div
         className="nui-traffic-lights nui-traffic-lights--native"
         aria-hidden="true"
         style={{ width: 78, height: 16, marginLeft: inset.x, marginTop: inset.y }}
       />
     );
   }
   ```

7. **CSS skin**
   `chrome/chrome.css`:
   ```css
   .nui-titlebar {
     position: relative;
     display: flex;
     align-items: center;
     height: var(--nui-titlebar-height, 38px);
     -webkit-app-region: drag;
     user-select: none;
   }
   .nui-titlebar--macos    { --nui-titlebar-height: 38px; }
   .nui-titlebar--windows  { --nui-titlebar-height: 32px; }
   .nui-titlebar--linux    { --nui-titlebar-height: 46px; }

   .nui-drag-region {
     position: absolute; inset: 0;
     -webkit-app-region: drag;
     pointer-events: auto; /* Issue #9901 workaround */
   }

   .nui-titlebar__content {
     position: relative;
     z-index: 1;
     display: flex; flex: 1;
     -webkit-app-region: no-drag;
   }

   /* WindowControls */
   .nui-window-controls {
     display: flex;
     -webkit-app-region: no-drag;
   }
   .nui-window-controls[data-platform="windows"] .nui-caption-button {
     width: 46px; height: 32px;
     border: none; background: transparent;
     color: var(--nui-color-fg);
     transition: background-color var(--nui-duration-150) var(--nui-ease-standard);
   }
   .nui-window-controls[data-platform="windows"] .nui-caption-button[data-state="hover"]    { background: rgba(0,0,0,0.05); }
   .nui-window-controls[data-platform="windows"] .nui-caption-button--close[data-state="hover"] { background: #c42b1c; color: white; }

   /* High contrast */
   @media (forced-colors: active) {
     .nui-caption-button { background: ButtonFace; color: ButtonText; border: 1px solid ButtonText; }
     .nui-caption-button:focus-visible { outline: 2px solid Highlight; }
   }
   ```

   Adwaita-flavored skin in `data-platform="linux"` is similar but uses Adwaita radius and accent.

8. **Public exports**
   `packages/react/src/index.ts`:
   ```ts
   export { Titlebar } from "./chrome/Titlebar";
   export { WindowControls } from "./chrome/WindowControls";
   export { TrafficLights } from "./chrome/TrafficLights";
   export { DragRegion } from "./chrome/DragRegion";
   ```

   Side-effect import for the chrome CSS — bundle into the package's CSS export or document the consumer-side `import "@native-ui/react/chrome.css"` pattern. Add a `./chrome.css` export to `package.json`.

9. **Vitest Browser Mode tests**
   - In `chrome: 'native'` mode, `<Titlebar>` returns `null`.
   - In `chrome: 'custom'` on macOS, `<WindowControls>` returns `null` and `<TrafficLights>` renders.
   - In `chrome: 'custom'` on Windows, `<WindowControls>` renders and `<TrafficLights>` returns `null`.
   - `<CaptionButton>` `aria-label` matches the kind.
   - Hover state changes `data-state="hover"` (Browser Mode for real CSS).

## Acceptance criteria

- [ ] All four components render correctly in their applicable mode/platform combos and return `null` otherwise.
- [ ] In `chrome: 'native'` mode, NO chrome HTML is rendered — the components are functionally absent.
- [ ] Caption buttons use `<button>` (real semantic) not `<div role="button">`.
- [ ] Tab order skips the chrome by default (no `tabIndex` set).
- [ ] `data-tauri-drag-region` is set on the drag div.
- [ ] On macOS in `chrome: 'custom'`, `<TrafficLights variant="native" />` calls `chromeApplyTitleBar` once on mount with the configured inset.
- [ ] CSS handles `forced-colors: active` correctly (uses `ButtonFace`, `ButtonText`, `Highlight`).
- [ ] Visual snapshots exist for each platform skin via the kitchen-sink ([task 19](./19-kitchen-sink-example.md)).

## Out of scope

- `<MenuBar>` — [task 16](./16-custom-chrome-menubar.md).
- Win 11 caption-hover state from native events — [task 14](./14-windows-snap-layouts.md). The DOM-event fallback in this task is replaced.
- Touchscreen drag handling — out of MVP per [04-platform-windows.md § trap 6](../design/04-platform-windows.md#eight-specific-windows-traps).
- Linux KDE SSD path — handled by component returning `null` on KDE; v1.1 work elsewhere.

## Notes

- The traffic-light "native" variant deliberately renders an empty placeholder. This is the recommended Apple HIG pattern; the real AppKit buttons sit on top because of the plugin's `applyTitleBar` call. Don't conflate it with `<TrafficLights variant="html" />` (rare, accessibility-discouraged).
- `getCurrentWebviewWindow()` returns the window the React tree is mounted in. Multi-window apps need to scope per window — out of MVP for these components.
- Tab-order policy: chrome should not be in tab order *by default*. Apps that want a focusable command palette in the titlebar can set `tabIndex={0}` on their child.
