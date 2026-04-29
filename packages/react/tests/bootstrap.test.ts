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

const baseInfo: PlatformInfo = {
  os: "macos",
  version: "14.0",
  de: null,
  globalMenuAvailable: null,
  isAppStoreBuild: false,
  supportsMica: false,
  supportsAcrylic: false,
  supportsLiquidGlass: false,
  supportsVibrancy: true,
  hasNativeDecorations: true,
};

const baseSnapshot: ThemeSnapshot = {
  scheme: "dark",
  accent: { rgba: [10, 132, 255, 255], name: "blue" },
  contrast: "standard",
  reducedMotion: false,
};

beforeEach(() => {
  platformInfoMock.mockReset();
  themeGetMock.mockReset();
  themeSubscribeMock.mockReset();
  themeSubscribeMock.mockResolvedValue(undefined);
  document.documentElement.removeAttribute("data-platform");
  document.documentElement.removeAttribute("data-chrome-mode");
  document.documentElement.removeAttribute("data-de");
  document.documentElement.removeAttribute("data-color-scheme");
  document.documentElement.removeAttribute("data-contrast");
  document.documentElement.removeAttribute("data-reduced-motion");
  document.documentElement.removeAttribute("style");
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("bootstrap()", () => {
  it("sets <html data-platform>, data-chrome-mode, and data-color-scheme", async () => {
    platformInfoMock.mockResolvedValue({ ...baseInfo, os: "windows", de: null });
    themeGetMock.mockResolvedValue(baseSnapshot);

    const mod = await import("../src/bootstrap");
    await mod.bootstrap({ chrome: "native" });

    expect(document.documentElement.dataset.platform).toBe("windows");
    expect(document.documentElement.dataset.chromeMode).toBe("native");
    expect(document.documentElement.dataset.colorScheme).toBe("dark");
    expect(mod.getPlatform()).toBe("windows");
    expect(mod.getChromeMode()).toBe("native");
    expect(mod.isReady()).toBe(true);
    expect(themeSubscribeMock).toHaveBeenCalledOnce();
  });

  it("writes data-de when the desktop environment is reported", async () => {
    platformInfoMock.mockResolvedValue({
      ...baseInfo,
      os: "linux",
      de: "gnome",
      hasNativeDecorations: true,
    });
    themeGetMock.mockResolvedValue(baseSnapshot);

    const mod = await import("../src/bootstrap");
    await mod.bootstrap();

    expect(document.documentElement.dataset.de).toBe("gnome");
  });

  it("throws when chrome: 'custom' but tauri.conf.json keeps native decorations", async () => {
    platformInfoMock.mockResolvedValue({ ...baseInfo, hasNativeDecorations: true });
    themeGetMock.mockResolvedValue(baseSnapshot);

    const mod = await import("../src/bootstrap");
    await expect(mod.bootstrap({ chrome: "custom" })).rejects.toThrow(
      /chrome: 'custom' requires `decorations: false`/,
    );
  });

  it("does not throw with assertConfig: false even on misconfiguration", async () => {
    platformInfoMock.mockResolvedValue({ ...baseInfo, hasNativeDecorations: true });
    themeGetMock.mockResolvedValue(baseSnapshot);

    const mod = await import("../src/bootstrap");
    await expect(
      mod.bootstrap({ chrome: "custom", assertConfig: false }),
    ).resolves.toBeUndefined();
  });

  it("warns but does not throw for chrome: 'native' with decorations: false", async () => {
    platformInfoMock.mockResolvedValue({ ...baseInfo, hasNativeDecorations: false });
    themeGetMock.mockResolvedValue(baseSnapshot);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const mod = await import("../src/bootstrap");
    await mod.bootstrap({ chrome: "native" });

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("chrome: 'native' but decorations: false"),
    );
  });

  it("populates accent CSS custom properties from themeGet()", async () => {
    platformInfoMock.mockResolvedValue(baseInfo);
    themeGetMock.mockResolvedValue({
      ...baseSnapshot,
      accent: { rgba: [255, 128, 64, 204], name: null },
    });

    const mod = await import("../src/bootstrap");
    await mod.bootstrap();

    const root = document.documentElement;
    expect(root.style.getPropertyValue("--nui-accent-r")).toBe("255");
    expect(root.style.getPropertyValue("--nui-accent-g")).toBe("128");
    expect(root.style.getPropertyValue("--nui-accent-b")).toBe("64");
    expect(root.style.getPropertyValue("--nui-accent-a")).toBe(String(204 / 255));
  });
});
