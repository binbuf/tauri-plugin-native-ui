import {
  WebviewWindow,
  getAllWebviewWindows,
} from "@tauri-apps/api/webviewWindow";

export type MiniAppName =
  | "notes"
  | "calendar"
  | "calculator"
  | "contacts"
  | "music";

const TITLES: Record<MiniAppName, string> = {
  notes: "Notes",
  calendar: "Calendar",
  calculator: "Calculator",
  contacts: "Contacts",
  music: "Music",
};

export interface LaunchOpts {
  newNote?: boolean;
}

export async function launchMiniApp(
  name: MiniAppName,
  opts: LaunchOpts = {},
): Promise<void> {
  const label = `mini-${name}`;
  const url = `/mini/${name}${opts.newNote ? "?new=1" : ""}`;

  const existing = (await getAllWebviewWindows()).find(
    (w) => w.label === label,
  );
  if (existing) {
    await existing.show();
    await existing.unminimize().catch(() => {});
    await existing.setFocus();
    if (opts.newNote) {
      await existing.emit("mini:new-note", {});
    }
    return;
  }

  const win = new WebviewWindow(label, {
    url,
    title: TITLES[name],
    width: 800,
    height: 600,
    minWidth: 480,
    minHeight: 360,
    decorations: false,
    visible: true,
  });

  win.once("tauri://error", (event) => {
    console.error(`[launcher] failed to open ${label}:`, event.payload);
  });
}
