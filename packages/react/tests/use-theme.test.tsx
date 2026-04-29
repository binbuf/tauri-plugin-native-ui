import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { Event, UnlistenFn } from "@tauri-apps/api/event";
import type { ThemeChangedPayload } from "@native-ui/tauri";

type ThemeChangedHandler = (e: Event<ThemeChangedPayload>) => void;

const { onThemeChangedMock, themeGetMock, unlistenMock } = vi.hoisted(() => ({
  onThemeChangedMock: vi.fn(),
  themeGetMock: vi.fn(),
  unlistenMock: vi.fn(),
}));

vi.mock("@native-ui/tauri", async () => {
  const actual = await vi.importActual<typeof import("@native-ui/tauri")>(
    "@native-ui/tauri",
  );
  return {
    ...actual,
    onThemeChanged: onThemeChangedMock,
    themeGet: themeGetMock,
  };
});

import { useTheme } from "../src/hooks/use-theme";

let lastHandler: ThemeChangedHandler | null = null;

beforeEach(() => {
  onThemeChangedMock.mockReset();
  themeGetMock.mockReset();
  unlistenMock.mockReset();
  lastHandler = null;
  onThemeChangedMock.mockImplementation(async (h: ThemeChangedHandler) => {
    lastHandler = h;
    return unlistenMock as unknown as UnlistenFn;
  });
  themeGetMock.mockResolvedValue({
    scheme: "dark",
    accent: { rgba: [0, 122, 255, 255], name: null },
    contrast: "standard",
    reducedMotion: false,
  });
  document.documentElement.dataset.colorScheme = "light";
});

afterEach(() => {
  vi.restoreAllMocks();
});

function Probe({ onScheme }: { onScheme: (s: string) => void }) {
  const scheme = useTheme();
  onScheme(scheme);
  return null;
}

describe("useTheme()", () => {
  it("returns the initial value from data-color-scheme then updates on event", async () => {
    document.documentElement.dataset.colorScheme = "light";
    const seen: string[] = [];
    await act(async () => {
      render(<Probe onScheme={(s) => seen.push(s)} />);
    });
    expect(seen[0]).toBe("light");

    // The themeGet() resolution updates the state.
    await act(async () => {
      await Promise.resolve();
    });
    expect(seen[seen.length - 1]).toBe("dark");

    // Fire the live event handler.
    await act(async () => {
      lastHandler?.({ payload: { scheme: "light" } } as Event<ThemeChangedPayload>);
    });
    expect(seen[seen.length - 1]).toBe("light");
    expect(document.documentElement.dataset.colorScheme).toBe("light");
  });

  it("unsubscribes on unmount", async () => {
    let unmount = () => {};
    await act(async () => {
      const r = render(<Probe onScheme={() => {}} />);
      unmount = r.unmount;
    });
    await act(async () => {
      await Promise.resolve();
    });
    unmount();
    // The unlisten promise resolves asynchronously.
    await Promise.resolve();
    await Promise.resolve();
    expect(unlistenMock).toHaveBeenCalled();
  });
});
