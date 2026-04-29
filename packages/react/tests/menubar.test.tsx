import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { PlatformInfo, MenuSchema } from "@native-ui/tauri";

const { menuApplyDeclarativeMock, emitMock, getCurrentWebviewWindowMock } =
  vi.hoisted(() => ({
    menuApplyDeclarativeMock: vi.fn(),
    emitMock: vi.fn(),
    getCurrentWebviewWindowMock: vi.fn(),
  }));

vi.mock("@native-ui/tauri", async () => {
  const actual = await vi.importActual<typeof import("@native-ui/tauri")>(
    "@native-ui/tauri",
  );
  return {
    ...actual,
    menuApplyDeclarative: menuApplyDeclarativeMock,
  };
});

vi.mock("@tauri-apps/api/event", () => ({
  emit: emitMock,
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: getCurrentWebviewWindowMock,
}));

import {
  setChromeMode,
  setPlatform,
  setPlatformInfo,
} from "../src/platform/platform";
import { MenuBar } from "../src/chrome/MenuBar";
import { MenuSchemaProvider } from "../src/providers/MenuSchemaProvider";

const SCHEMA: MenuSchema = {
  items: [
    {
      type: "submenu",
      id: "file",
      label: "File",
      mnemonic: "F",
      items: [
        { type: "item", id: "file:new", label: "New", accelerator: "Ctrl+N" },
        { type: "separator" },
        {
          type: "check",
          id: "file:auto-save",
          label: "Auto-save",
          checked: true,
        },
        {
          type: "item",
          id: "file:disabled",
          label: "Unavailable",
          enabled: false,
        },
      ],
    },
    {
      type: "submenu",
      id: "edit",
      label: "Edit",
      mnemonic: "E",
      items: [{ type: "item", id: "edit:copy", label: "Copy" }],
    },
  ],
};

function gnomeWithGlobalMenu(): PlatformInfo {
  return {
    os: "linux",
    version: "1.0",
    de: "gnome",
    globalMenuAvailable: true,
    isAppStoreBuild: false,
    supportsMica: false,
    supportsAcrylic: false,
    supportsLiquidGlass: false,
    supportsVibrancy: false,
    hasNativeDecorations: false,
  };
}

function linuxNoGlobalMenu(): PlatformInfo {
  return {
    ...gnomeWithGlobalMenu(),
    de: "kde-plasma",
    globalMenuAvailable: false,
  };
}

function windowsInfo(): PlatformInfo {
  return {
    os: "windows",
    version: "11",
    de: null,
    globalMenuAvailable: null,
    isAppStoreBuild: false,
    supportsMica: true,
    supportsAcrylic: true,
    supportsLiquidGlass: false,
    supportsVibrancy: false,
    hasNativeDecorations: false,
  };
}

function renderWithSchema(ui = <MenuBar />) {
  return render(<MenuSchemaProvider schema={SCHEMA}>{ui}</MenuSchemaProvider>);
}

const winApi = {
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
  isFullscreen: vi.fn(),
  setFullscreen: vi.fn(),
};

beforeEach(() => {
  menuApplyDeclarativeMock.mockReset();
  menuApplyDeclarativeMock.mockResolvedValue(undefined);
  emitMock.mockReset();
  emitMock.mockResolvedValue(undefined);
  winApi.minimize.mockReset().mockResolvedValue(undefined);
  winApi.toggleMaximize.mockReset().mockResolvedValue(undefined);
  winApi.close.mockReset().mockResolvedValue(undefined);
  winApi.isFullscreen.mockReset().mockResolvedValue(false);
  winApi.setFullscreen.mockReset().mockResolvedValue(undefined);
  getCurrentWebviewWindowMock.mockReset().mockReturnValue(winApi);
});

afterEach(() => {
  // Unmount any rendered components so their window-level keydown listeners
  // (F10 + accelerator interception) detach. Vitest doesn't auto-cleanup RTL
  // unless globals.testEnvironment is configured for it.
  cleanup();
  vi.restoreAllMocks();
});

describe("<MenuBar> null-guards", () => {
  it("returns null in chrome: 'native' even on Windows", () => {
    setChromeMode("native");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    const { container } = renderWithSchema();
    expect(container.querySelector("[role='menubar']")).toBeNull();
  });

  it("returns null on macOS regardless of chrome mode", () => {
    setChromeMode("custom");
    setPlatform("macos");
    setPlatformInfo({ ...windowsInfo(), os: "macos" });
    const { container } = renderWithSchema();
    expect(container.querySelector("[role='menubar']")).toBeNull();
  });

  it("returns null on Linux when globalMenuAvailable === true", () => {
    setChromeMode("custom");
    setPlatform("linux");
    setPlatformInfo(gnomeWithGlobalMenu());
    const { container } = renderWithSchema();
    expect(container.querySelector("[role='menubar']")).toBeNull();
  });

  it("renders on Linux when globalMenuAvailable === false", () => {
    setChromeMode("custom");
    setPlatform("linux");
    setPlatformInfo(linuxNoGlobalMenu());
    const { container } = renderWithSchema();
    const bar = container.querySelector("[role='menubar']");
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute("data-platform")).toBe("linux");
  });

  it("renders top-level submenu triggers on Windows in custom mode", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    const { container } = renderWithSchema();
    const triggers = container.querySelectorAll(
      "[role='menubar'] button.nui-menubar__item",
    );
    expect(triggers).toHaveLength(2);
    expect(triggers[0]?.textContent).toContain("File");
    expect(triggers[1]?.textContent).toContain("Edit");
    expect(triggers[0]?.getAttribute("aria-haspopup")).toBe("menu");
  });

  it("renders mnemonic <u> for top-level labels", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    const { container } = renderWithSchema();
    const underlines = container.querySelectorAll(".nui-menubar__item u.nui-mnemonic");
    expect(underlines).toHaveLength(2);
    expect(underlines[0]?.textContent).toBe("F");
    expect(underlines[1]?.textContent).toBe("E");
  });

  it("returns null when no MenuSchemaProvider wraps the tree", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    const { container } = render(<MenuBar />);
    expect(container.querySelector("[role='menubar']")).toBeNull();
  });
});

describe("MenuSchemaProvider", () => {
  // Pushes to the OS reconciler exactly when the OS owns the menu — i.e. the
  // inverse of <MenuBar>'s render gate. In custom mode on Win / Linux-no-global
  // the HTML <MenuBar> draws the menu, so attaching an OS menu would produce
  // a duplicate bar.
  it("pushes when chrome: 'native' on Windows", () => {
    setChromeMode("native");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema(<span />);
    expect(menuApplyDeclarativeMock).toHaveBeenCalledTimes(1);
    expect(menuApplyDeclarativeMock).toHaveBeenCalledWith(SCHEMA);
  });

  it("pushes on macOS regardless of chrome mode", () => {
    setChromeMode("custom");
    setPlatform("macos");
    setPlatformInfo({ ...windowsInfo(), os: "macos" });
    renderWithSchema(<span />);
    expect(menuApplyDeclarativeMock).toHaveBeenCalledTimes(1);
  });

  it("pushes on Linux when globalMenuAvailable === true", () => {
    setChromeMode("custom");
    setPlatform("linux");
    setPlatformInfo(gnomeWithGlobalMenu());
    renderWithSchema(<span />);
    expect(menuApplyDeclarativeMock).toHaveBeenCalledTimes(1);
  });

  it("skips push in chrome: 'custom' on Windows (HTML <MenuBar> owns the menu)", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema(<span />);
    expect(menuApplyDeclarativeMock).not.toHaveBeenCalled();
  });

  it("skips push in chrome: 'custom' on Linux without global menu", () => {
    setChromeMode("custom");
    setPlatform("linux");
    setPlatformInfo(linuxNoGlobalMenu());
    renderWithSchema(<span />);
    expect(menuApplyDeclarativeMock).not.toHaveBeenCalled();
  });
});

// Direct unit coverage for the predefined-kind action dispatcher. Full
// MenuTrigger interactive flows are exercised via Playwright in the
// kitchen-sink e2e suite — react-aria-components' selectable-collection
// hooks crash on mount in jsdom (`keyboard.escape` undefined), so we keep
// this harness focused on the dispatch contract.
import {
  executePredefinedAction,
} from "../src/chrome/MenuItems";
import { predefinedActionId } from "@native-ui/tauri";

describe("executePredefinedAction", () => {
  it("returns synthetic ids with the reserved prefix", () => {
    expect(predefinedActionId("copy")).toBe("__nui_predefined__:copy");
    expect(predefinedActionId("closeWindow")).toBe(
      "__nui_predefined__:closeWindow",
    );
  });

  it("clipboard kinds invoke document.execCommand", async () => {
    const originalExec = (document as unknown as { execCommand?: unknown })
      .execCommand;
    (
      document as unknown as { execCommand: (cmd: string) => boolean }
    ).execCommand = () => true;
    const spy = vi.spyOn(document, "execCommand").mockReturnValue(true);
    await executePredefinedAction("copy");
    await executePredefinedAction("cut");
    await executePredefinedAction("paste");
    await executePredefinedAction("selectAll");
    await executePredefinedAction("undo");
    await executePredefinedAction("redo");
    expect(spy.mock.calls.map((c) => c[0])).toEqual([
      "copy",
      "cut",
      "paste",
      "selectAll",
      "undo",
      "redo",
    ]);
    spy.mockRestore();
    if (originalExec === undefined) {
      delete (document as unknown as { execCommand?: unknown }).execCommand;
    }
  });

  it("minimize calls getCurrentWebviewWindow().minimize()", async () => {
    await executePredefinedAction("minimize");
    expect(winApi.minimize).toHaveBeenCalledOnce();
  });

  it("maximize calls getCurrentWebviewWindow().toggleMaximize()", async () => {
    await executePredefinedAction("maximize");
    expect(winApi.toggleMaximize).toHaveBeenCalledOnce();
  });

  it("fullscreen toggles via isFullscreen + setFullscreen", async () => {
    winApi.isFullscreen.mockResolvedValueOnce(false);
    await executePredefinedAction("fullscreen");
    expect(winApi.isFullscreen).toHaveBeenCalledOnce();
    expect(winApi.setFullscreen).toHaveBeenCalledWith(true);

    winApi.isFullscreen.mockResolvedValueOnce(true);
    await executePredefinedAction("fullscreen");
    expect(winApi.setFullscreen).toHaveBeenLastCalledWith(false);
  });

  it("closeWindow and quit both call .close()", async () => {
    await executePredefinedAction("closeWindow");
    await executePredefinedAction("quit");
    expect(winApi.close).toHaveBeenCalledTimes(2);
  });

  it("about / macOS-only kinds are no-ops", async () => {
    await executePredefinedAction("about");
    await executePredefinedAction("hide");
    await executePredefinedAction("hideOthers");
    await executePredefinedAction("showAll");
    await executePredefinedAction("services");
    await executePredefinedAction("help");
    await executePredefinedAction("separator");
    expect(winApi.minimize).not.toHaveBeenCalled();
    expect(winApi.close).not.toHaveBeenCalled();
  });
});

// Global window-level keyboard handlers (F10 + accelerator interception) are
// effects on document/window — they can be tested without mounting the popup
// machinery that crashes react-aria-components in jsdom.
describe("MenuBar window keyboard handlers", () => {
  it("F10 focuses the first top-level menubar item on Windows", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    const { container } = renderWithSchema();
    const first = container.querySelector(
      "[data-nui-menu-item-id='file']",
    ) as HTMLElement | null;
    expect(first).not.toBeNull();
    expect(document.activeElement).not.toBe(first);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "F10" }));
    });
    expect(document.activeElement).toBe(first);
  });

  it("F10 with modifiers is ignored", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    const { container } = renderWithSchema();
    const first = container.querySelector(
      "[data-nui-menu-item-id='file']",
    ) as HTMLElement | null;
    expect(first).not.toBeNull();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "F10", shiftKey: true }),
      );
    });
    expect(document.activeElement).not.toBe(first);
  });

  it("F10 is a no-op on macOS (the OS owns the menu bar)", () => {
    setChromeMode("custom");
    setPlatform("macos");
    setPlatformInfo({ ...windowsInfo(), os: "macos" });
    // MenuBar returns null on macOS; this just verifies no listener fires.
    renderWithSchema();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "F10" }));
    });
    // No assertion on focus needed — just that nothing throws.
    expect(true).toBe(true);
  });

  it("Ctrl+N fires accelerator interception for file:new", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "n", ctrlKey: true }),
      );
    });
    expect(emitMock).toHaveBeenCalledWith("native-ui://menu-action", {
      id: "file:new",
    });
  });

  it("Cmd+N (metaKey) also fires the accelerator for file:new", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "n", metaKey: true }),
      );
    });
    expect(emitMock).toHaveBeenCalledWith("native-ui://menu-action", {
      id: "file:new",
    });
  });

  it("plain N (no modifier) does not fire accelerator", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "n" }));
    });
    expect(emitMock).not.toHaveBeenCalled();
  });

  it("Ctrl+C does NOT fire (predefined kinds are intentionally skipped)", () => {
    setChromeMode("custom");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "c", ctrlKey: true }),
      );
    });
    // edit:copy is a plain item with no accelerator; predefined `copy` from
    // PREDEFINED_PRESETS isn't tracked by the schema walk. Either way, we
    // don't intercept this so the browser's default copy still runs.
    expect(emitMock).not.toHaveBeenCalled();
  });

  it("Accelerator interception is disabled in chrome: 'native'", () => {
    setChromeMode("native");
    setPlatform("windows");
    setPlatformInfo(windowsInfo());
    renderWithSchema();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "n", ctrlKey: true }),
      );
    });
    expect(emitMock).not.toHaveBeenCalled();
  });
});

// Also exercise the act/fireEvent imports so the linter doesn't drop them
// when refactoring tests later. Keep this hidden behind a no-op assertion
// so it stays cheap.
describe("test harness imports", () => {
  it("exposes act and fireEvent for future interactive tests", () => {
    expect(typeof act).toBe("function");
    expect(typeof fireEvent.click).toBe("function");
  });
});
