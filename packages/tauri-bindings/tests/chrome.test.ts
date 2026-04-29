import { describe, expect, it, vi, beforeEach } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

import {
  CHROME_APPLY_BACKDROP_COMMAND,
  CHROME_APPLY_TITLEBAR_COMMAND,
  chromeApplyBackdrop,
  chromeApplyTitleBar,
} from "../src/chrome";
import type {
  BackdropApplied,
  BackdropOptions,
  TitleBarApplied,
  TitleBarOptions,
} from "../src/types";

beforeEach(() => {
  invokeMock.mockReset();
});

describe("chromeApplyTitleBar", () => {
  it("invokes the namespaced chrome_apply_titlebar command and returns the applied snapshot", async () => {
    const opts: TitleBarOptions = {
      style: "overlay",
      inset: { x: 19, y: 24 },
      label: "main",
      transparent: false,
    };
    const applied: TitleBarApplied = {
      style: "overlay",
      inset: { x: 19, y: 24 },
      transparent: false,
    };
    invokeMock.mockResolvedValueOnce(applied);

    const result = await chromeApplyTitleBar(opts);

    expect(invokeMock).toHaveBeenCalledWith(
      "plugin:native-ui|chrome_apply_titlebar",
      { opts },
    );
    expect(CHROME_APPLY_TITLEBAR_COMMAND).toBe("plugin:native-ui|chrome_apply_titlebar");
    expect(result).toBe(applied);
  });

  it("maps a window-not-found error string into a typed WindowNotFoundError", async () => {
    invokeMock.mockRejectedValueOnce('window "settings" not found');

    await expect(
      chromeApplyTitleBar({ style: "native", label: "settings" }),
    ).rejects.toMatchObject({
      name: "WindowNotFoundError",
      window: "settings",
    });
  });
});

describe("chromeApplyBackdrop", () => {
  it("invokes the namespaced chrome_apply_backdrop command and returns the applied snapshot", async () => {
    const opts: BackdropOptions = {
      type: "vibrancy",
      material: "sidebar",
      label: "main",
    };
    const applied: BackdropApplied = { type: "vibrancy", applied: "native" };
    invokeMock.mockResolvedValueOnce(applied);

    const result = await chromeApplyBackdrop(opts);

    expect(invokeMock).toHaveBeenCalledWith(
      "plugin:native-ui|chrome_apply_backdrop",
      { opts },
    );
    expect(CHROME_APPLY_BACKDROP_COMMAND).toBe(
      "plugin:native-ui|chrome_apply_backdrop",
    );
    expect(result).toBe(applied);
  });

  it("returns a css-fallback shape unmodified for capability-gated kinds", async () => {
    const opts: BackdropOptions = { type: "mica", dark: true };
    const applied: BackdropApplied = { type: "mica", applied: "css-fallback" };
    invokeMock.mockResolvedValueOnce(applied);

    await expect(chromeApplyBackdrop(opts)).resolves.toEqual(applied);
  });

  it("maps an unsupported error string into a typed UnsupportedError", async () => {
    invokeMock.mockRejectedValueOnce(
      "operation not supported on this platform: Mica/Acrylic/Tabbed are Windows-only backdrop kinds",
    );

    await expect(
      chromeApplyBackdrop({ type: "mica" }),
    ).rejects.toMatchObject({
      name: "UnsupportedError",
    });
  });
});
