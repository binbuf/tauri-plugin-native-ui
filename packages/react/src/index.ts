// SPDX-License-Identifier: MIT OR Apache-2.0

export {
  bootstrap,
  getChromeMode,
  getPlatform,
  getPlatformInfo,
  isReady,
  applyAccent,
  type BootstrapOptions,
  type ChromeMode,
} from "./bootstrap";
export { useTheme } from "./hooks/use-theme";
export { useAccent } from "./hooks/use-accent";
export { useContrast } from "./hooks/use-contrast";
export { useReducedMotion } from "./hooks/use-reduced-motion";
export { useTray } from "./hooks/use-tray";
export { useChromeMode, usePlatform } from "./hooks/use-platform";
export { ThemeProvider } from "./providers/ThemeProvider";
export { Titlebar, type TitlebarProps } from "./chrome/Titlebar";
export { WindowControls } from "./chrome/WindowControls";
export {
  TrafficLights,
  type TrafficLightsProps,
  type TrafficLightInset,
} from "./chrome/TrafficLights";
export { DragRegion, type DragRegionProps } from "./chrome/DragRegion";
export { MenuBar, type MenuBarProps } from "./chrome/MenuBar";
export {
  MenuSchemaProvider,
  useMenuSchema,
  type MenuSchemaProviderProps,
} from "./providers/MenuSchemaProvider";
