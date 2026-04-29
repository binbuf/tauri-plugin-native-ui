import type { CustomProjectConfig } from "lost-pixel";

const platform =
  process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : "ubuntu";

export const config: CustomProjectConfig = {
  pageShots: {
    baseUrl: "http://localhost:1420",
    pages: [
      { path: "/states/titlebar", name: "states-titlebar" },
      { path: "/states/buttons", name: "states-buttons" },
      { path: "/states/menu", name: "states-menu" },
      { path: "/states/icons-grid", name: "states-icons-grid" },
      { path: "/theme/light", name: "theme-light" },
      { path: "/theme/dark", name: "theme-dark" },
    ],
  },
  setPathsViewports: [
    { width: 800, height: 600 },
    { width: 1280, height: 800 },
  ],
  imagePathBaseline: `lost-pixel/baseline/${platform}`,
  imagePathCurrent: `lost-pixel/current/${platform}`,
  imagePathDifference: `lost-pixel/difference/${platform}`,
  threshold: 0.001,
  waitBeforeScreenshot: 500,
};
