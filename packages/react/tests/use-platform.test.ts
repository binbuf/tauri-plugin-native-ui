import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformInfo, ThemeSnapshot } from "@native-ui/tauri";

const { platformInfoMock, themeGetMock, themeSubscribeMock } = vi.hoisted(() => ({
  platformInfoMock: vi.fn<() => Promise<PlatformInfo>>(),
  themeGetMock: vi.fn<() => Promise<ThemeSnapshot>>(),
  themeSubscribeMock: vi.fn<() => Promise<void>>(),
}));

vi.mock("@native-ui/tauri", async () => {
  const actual = await vi.importActual<typeof import("@native-ui/tauri")>(
    "@native-ui/tauri",
  );
  return {
    ...actual,
    platformInfo: platformInfoMock,
    themeGet: themeGetMock,
    themeSubscribe: themeSubscribeMock,
  };
});

beforeEach(() => {
  platformInfoMock.mockReset();
  themeGetMock.mockReset();
  themeSubscribeMock.mockReset();
  themeSubscribeMock.mockResolvedValue(undefined);
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("usePlatform / useChromeMode", () => {
  it("returns the values that bootstrap() captured", async () => {
    platformInfoMock.mockResolvedValue({
      os: "linux",
      version: "6.5",
      de: "kde-plasma",
      globalMenuAvailable: false,
      isAppStoreBuild: false,
      supportsMica: false,
      supportsAcrylic: false,
      supportsLiquidGlass: false,
      supportsVibrancy: false,
      hasNativeDecorations: false,
    });
    themeGetMock.mockResolvedValue({
      scheme: "dark",
      accent: { rgba: [0, 0, 0, 255], name: null },
      contrast: "standard",
      reducedMotion: false,
    });

    const { bootstrap } = await import("../src/bootstrap");
    const { usePlatform, useChromeMode } = await import("../src/hooks/use-platform");
    await bootstrap({ chrome: "custom", assertConfig: false });
    expect(usePlatform()).toBe("linux");
    expect(useChromeMode()).toBe("custom");
  });
});
