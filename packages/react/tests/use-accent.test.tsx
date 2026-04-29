import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { Event, UnlistenFn } from "@tauri-apps/api/event";
import type { AccentChangedPayload } from "@native-ui/tauri";

type AccentChangedHandler = (e: Event<AccentChangedPayload>) => void;

const { onAccentChangedMock, themeGetMock, unlistenMock } = vi.hoisted(() => ({
  onAccentChangedMock: vi.fn(),
  themeGetMock: vi.fn(),
  unlistenMock: vi.fn(),
}));

vi.mock("@native-ui/tauri", async () => {
  const actual = await vi.importActual<typeof import("@native-ui/tauri")>(
    "@native-ui/tauri",
  );
  return {
    ...actual,
    onAccentChanged: onAccentChangedMock,
    themeGet: themeGetMock,
  };
});

import { useAccent } from "../src/hooks/use-accent";

let lastHandler: AccentChangedHandler | null = null;

beforeEach(() => {
  onAccentChangedMock.mockReset();
  themeGetMock.mockReset();
  unlistenMock.mockReset();
  lastHandler = null;
  onAccentChangedMock.mockImplementation(async (h: AccentChangedHandler) => {
    lastHandler = h;
    return unlistenMock as unknown as UnlistenFn;
  });
  themeGetMock.mockResolvedValue({
    scheme: "light",
    accent: { rgba: [10, 20, 30, 255], name: null },
    contrast: "standard",
    reducedMotion: false,
  });
  document.documentElement.removeAttribute("style");
});

afterEach(() => {
  vi.restoreAllMocks();
});

function Probe() {
  useAccent();
  return null;
}

describe("useAccent()", () => {
  it("populates --nui-accent-* CSS vars from the initial themeGet snapshot", async () => {
    await act(async () => {
      render(<Probe />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--nui-accent-r")).toBe("10");
    expect(root.style.getPropertyValue("--nui-accent-g")).toBe("20");
    expect(root.style.getPropertyValue("--nui-accent-b")).toBe("30");
    expect(root.style.getPropertyValue("--nui-accent-a")).toBe("1");
  });

  it("updates --nui-accent-* on accent change events", async () => {
    await act(async () => {
      render(<Probe />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      lastHandler?.({
        payload: { accent: { rgba: [200, 100, 50, 128], name: null } },
      } as Event<AccentChangedPayload>);
    });
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--nui-accent-r")).toBe("200");
    expect(root.style.getPropertyValue("--nui-accent-g")).toBe("100");
    expect(root.style.getPropertyValue("--nui-accent-b")).toBe("50");
    expect(root.style.getPropertyValue("--nui-accent-a")).toBe(String(128 / 255));
  });
});
