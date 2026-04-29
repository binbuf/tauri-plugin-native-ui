import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";

const { chromeApplyTitleBarMock, getCurrentWebviewWindowMock } = vi.hoisted(() => ({
  chromeApplyTitleBarMock: vi.fn(),
  getCurrentWebviewWindowMock: vi.fn(),
}));

vi.mock("@native-ui/tauri", async () => {
  const actual = await vi.importActual<typeof import("@native-ui/tauri")>(
    "@native-ui/tauri",
  );
  return {
    ...actual,
    chromeApplyTitleBar: chromeApplyTitleBarMock,
  };
});

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: getCurrentWebviewWindowMock,
}));

import {
  setChromeMode,
  setPlatform,
} from "../src/platform/platform";
import { Titlebar } from "../src/chrome/Titlebar";
import { DragRegion } from "../src/chrome/DragRegion";
import { WindowControls } from "../src/chrome/WindowControls";
import { TrafficLights } from "../src/chrome/TrafficLights";

const winApi = {
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
};

beforeEach(() => {
  chromeApplyTitleBarMock.mockReset();
  chromeApplyTitleBarMock.mockResolvedValue({
    style: "overlay",
    inset: { x: 19, y: 24 },
    transparent: true,
  });
  winApi.minimize.mockReset();
  winApi.toggleMaximize.mockReset();
  winApi.close.mockReset();
  getCurrentWebviewWindowMock.mockReset();
  getCurrentWebviewWindowMock.mockReturnValue(winApi);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("<Titlebar>", () => {
  it("returns null in chrome: 'native'", () => {
    setChromeMode("native");
    setPlatform("windows");
    const { container } = render(<Titlebar>app</Titlebar>);
    expect(container.firstChild).toBeNull();
  });

  it("renders a header with platform + drag region in chrome: 'custom'", () => {
    setChromeMode("custom");
    setPlatform("windows");
    const { container } = render(
      <Titlebar>
        <Titlebar.LeftSlot>L</Titlebar.LeftSlot>
        <Titlebar.CenterSlot>C</Titlebar.CenterSlot>
        <Titlebar.RightSlot>R</Titlebar.RightSlot>
      </Titlebar>,
    );
    const header = container.querySelector("header.nui-titlebar");
    expect(header).not.toBeNull();
    expect(header?.getAttribute("data-platform")).toBe("windows");
    expect(header?.getAttribute("role")).toBe("banner");
    expect(container.querySelector("[data-tauri-drag-region]")).not.toBeNull();
    expect(container.querySelector(".nui-titlebar__slot--left")?.textContent).toBe("L");
    expect(container.querySelector(".nui-titlebar__slot--center")?.textContent).toBe(
      "C",
    );
    expect(container.querySelector(".nui-titlebar__slot--right")?.textContent).toBe(
      "R",
    );
  });
});

describe("<DragRegion>", () => {
  it("returns null in native mode", () => {
    setChromeMode("native");
    const { container } = render(<DragRegion />);
    expect(container.firstChild).toBeNull();
  });

  it("emits data-tauri-drag-region in custom mode", () => {
    setChromeMode("custom");
    const { container } = render(<DragRegion />);
    const div = container.querySelector("[data-tauri-drag-region]");
    expect(div).not.toBeNull();
    expect(div?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("<WindowControls>", () => {
  it("returns null on macOS even in custom mode", () => {
    setChromeMode("custom");
    setPlatform("macos");
    const { container } = render(<WindowControls />);
    expect(container.firstChild).toBeNull();
  });

  it("returns null in native mode on Windows", () => {
    setChromeMode("native");
    setPlatform("windows");
    const { container } = render(<WindowControls />);
    expect(container.firstChild).toBeNull();
  });

  it("renders three labelled <button> caption buttons on Windows", () => {
    setChromeMode("custom");
    setPlatform("windows");
    const { container } = render(<WindowControls />);
    const buttons = container.querySelectorAll("button.nui-caption-button");
    expect(buttons).toHaveLength(3);
    const labels = Array.from(buttons).map((b) => b.getAttribute("aria-label"));
    expect(labels).toEqual(["Minimize", "Maximize", "Close"]);
    for (const b of buttons) {
      expect(b.tagName).toBe("BUTTON");
      expect(b.getAttribute("type")).toBe("button");
      // Tab order skipped by default.
      expect(b.hasAttribute("tabindex")).toBe(false);
    }
  });

  it("wires caption clicks to the current webview window", () => {
    setChromeMode("custom");
    setPlatform("windows");
    const { container } = render(<WindowControls />);
    const buttons = container.querySelectorAll("button.nui-caption-button");
    fireEvent.click(buttons[0]!);
    fireEvent.click(buttons[1]!);
    fireEvent.click(buttons[2]!);
    expect(winApi.minimize).toHaveBeenCalledOnce();
    expect(winApi.toggleMaximize).toHaveBeenCalledOnce();
    expect(winApi.close).toHaveBeenCalledOnce();
  });

  it("toggles data-state on hover via DOM events (task 14 fallback)", () => {
    setChromeMode("custom");
    setPlatform("windows");
    const { container } = render(<WindowControls />);
    const close = container.querySelector(
      "button.nui-caption-button--close",
    ) as HTMLElement;
    expect(close.getAttribute("data-state")).toBe("idle");
    fireEvent.mouseEnter(close);
    expect(close.getAttribute("data-state")).toBe("hover");
    fireEvent.mouseDown(close);
    expect(close.getAttribute("data-state")).toBe("pressed");
    fireEvent.mouseUp(close);
    expect(close.getAttribute("data-state")).toBe("hover");
    fireEvent.mouseLeave(close);
    expect(close.getAttribute("data-state")).toBe("idle");
  });
});

describe("<TrafficLights>", () => {
  it("returns null in native chrome mode", () => {
    setChromeMode("native");
    setPlatform("macos");
    const { container } = render(<TrafficLights />);
    expect(container.firstChild).toBeNull();
    expect(chromeApplyTitleBarMock).not.toHaveBeenCalled();
  });

  it("returns null off-macOS even in custom mode", () => {
    setChromeMode("custom");
    setPlatform("windows");
    const { container } = render(<TrafficLights />);
    expect(container.firstChild).toBeNull();
    expect(chromeApplyTitleBarMock).not.toHaveBeenCalled();
  });

  it("calls chromeApplyTitleBar once on mount with the configured inset", async () => {
    setChromeMode("custom");
    setPlatform("macos");
    await act(async () => {
      render(<TrafficLights inset={{ x: 24, y: 30 }} />);
    });
    expect(chromeApplyTitleBarMock).toHaveBeenCalledTimes(1);
    expect(chromeApplyTitleBarMock).toHaveBeenCalledWith({
      style: "overlay",
      inset: { x: 24, y: 30 },
      transparent: true,
    });
  });

  it("renders a placeholder for the native variant", async () => {
    setChromeMode("custom");
    setPlatform("macos");
    let container!: HTMLElement;
    await act(async () => {
      const r = render(<TrafficLights />);
      container = r.container;
    });
    const ph = container.querySelector(".nui-traffic-lights--native");
    expect(ph).not.toBeNull();
    expect(ph?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders three labelled buttons for variant='html'", async () => {
    setChromeMode("custom");
    setPlatform("macos");
    let container!: HTMLElement;
    await act(async () => {
      const r = render(<TrafficLights variant="html" />);
      container = r.container;
    });
    const buttons = container.querySelectorAll(".nui-traffic-light");
    expect(buttons).toHaveLength(3);
    const labels = Array.from(buttons).map((b) => b.getAttribute("aria-label"));
    expect(labels).toEqual(["Close", "Minimize", "Zoom"]);
  });
});
