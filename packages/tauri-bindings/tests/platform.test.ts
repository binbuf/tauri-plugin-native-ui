import { describe, expect, it, vi, beforeEach } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

import { PLATFORM_INFO_COMMAND, platformInfo } from "../src/platform";
import type { PlatformInfo } from "../src/types";
import { PrivateApiRequiredError, NativeUiError } from "../src/errors";

beforeEach(() => {
  invokeMock.mockReset();
});

describe("platformInfo", () => {
  it("invokes the namespaced plugin command", async () => {
    const snapshot: PlatformInfo = {
      os: "macos",
      version: "14.5.0",
      de: null,
      globalMenuAvailable: null,
      isAppStoreBuild: false,
      supportsMica: false,
      supportsAcrylic: false,
      supportsLiquidGlass: true,
      supportsVibrancy: true,
      hasNativeDecorations: true,
    };
    invokeMock.mockResolvedValueOnce(snapshot);

    const result = await platformInfo();

    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith("plugin:native-ui|platform_info");
    expect(PLATFORM_INFO_COMMAND).toBe("plugin:native-ui|platform_info");
    expect(result).toBe(snapshot);
  });

  it("maps the private-api error string to PrivateApiRequiredError", async () => {
    invokeMock.mockRejectedValueOnce("private API required but disabled");
    await expect(platformInfo()).rejects.toBeInstanceOf(PrivateApiRequiredError);
  });

  it("falls back to NativeUiError for unknown error strings", async () => {
    invokeMock.mockRejectedValueOnce("something exploded");
    await expect(platformInfo()).rejects.toBeInstanceOf(NativeUiError);
  });
});
