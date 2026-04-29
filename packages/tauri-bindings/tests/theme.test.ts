import { describe, expect, it, vi, beforeEach } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

import {
  THEME_GET_COMMAND,
  THEME_SUBSCRIBE_COMMAND,
  themeGet,
  themeSubscribe,
} from "../src/theme";
import type { ThemeSnapshot } from "../src/types";

beforeEach(() => {
  invokeMock.mockReset();
});

describe("themeGet", () => {
  it("invokes the namespaced theme_get command and returns the snapshot", async () => {
    const snapshot: ThemeSnapshot = {
      scheme: "dark",
      accent: { rgba: [0, 122, 255, 255], name: null },
      contrast: "standard",
      reducedMotion: false,
    };
    invokeMock.mockResolvedValueOnce(snapshot);

    const result = await themeGet();

    expect(invokeMock).toHaveBeenCalledWith("plugin:native-ui|theme_get");
    expect(THEME_GET_COMMAND).toBe("plugin:native-ui|theme_get");
    expect(result).toBe(snapshot);
  });
});

describe("themeSubscribe", () => {
  it("invokes the namespaced theme_subscribe command and resolves to undefined", async () => {
    invokeMock.mockResolvedValueOnce(undefined);

    await expect(themeSubscribe()).resolves.toBeUndefined();
    expect(invokeMock).toHaveBeenCalledWith("plugin:native-ui|theme_subscribe");
    expect(THEME_SUBSCRIBE_COMMAND).toBe("plugin:native-ui|theme_subscribe");
  });
});
