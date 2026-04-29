import "@native-ui/tokens/css";
import "@native-ui/react/chrome.css";
import "@native-ui/icons/styles.css";
import "./main.css";

import { bootstrap } from "@native-ui/react";
import { invoke } from "@tauri-apps/api/core";
import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { MiniAppShell } from "./apps/MiniAppShell";
// Chrome sprite — must be inlined into the DOM before any `<Icon>` renders so
// `<use href="#nui-icon-...">` resolves. The icons package ships the sprite
// asset; bootstrap() doesn't auto-inject it (consumers wire it themselves).
import chromeSprite from "@native-ui/icons/sprite/chrome.svg?raw";

performance.mark("nui-bootstrap-start");

// Inject the chrome sprite once. The injected SVG is invisible
// (width/height: 0, position: absolute) and only exists to satisfy the
// `<use href="#nui-icon-{id}">` references in <Icon>.
{
  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.cssText =
    "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  container.innerHTML = chromeSprite;
  document.body.prepend(container);
}

const chromeMode = await invoke<string>("get_chrome_mode")
  .catch(() => "custom") as "native" | "custom";

await bootstrap({ chrome: chromeMode, assertConfig: false });

performance.mark("nui-bootstrap-end");
performance.measure("nui-bootstrap", "nui-bootstrap-start", "nui-bootstrap-end");

const isMiniAppWindow = window.location.pathname.startsWith("/mini/");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isMiniAppWindow ? <MiniAppShell /> : <App />}
  </React.StrictMode>,
);
