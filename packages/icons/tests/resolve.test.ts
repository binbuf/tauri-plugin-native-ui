import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom doesn't ship `document.fonts`, so the resolver's
// `hasSfPro()` / `hasSegoeFluentIcons()` would always return `false`
// without a stub. We mock the detect module so each test can set the
// availability boolean directly — easier than fighting jsdom.
vi.mock("../src/detect", async () => {
  const actual = await vi.importActual<typeof import("../src/detect")>(
    "../src/detect",
  );
  return {
    ...actual,
    hasSfPro: vi.fn(() => false),
    hasSegoeFluentIcons: vi.fn(() => false),
  };
});

import { resolve, spriteIdOf } from "../src/resolve";
import { iconCount, registry } from "../src/registry";
import { hasSfPro, hasSegoeFluentIcons } from "../src/detect";

const mockedHasSfPro = vi.mocked(hasSfPro);
const mockedHasSegoeFluentIcons = vi.mocked(hasSegoeFluentIcons);

beforeEach(() => {
  mockedHasSfPro.mockReturnValue(false);
  mockedHasSegoeFluentIcons.mockReturnValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("registry", () => {
  it("has at least 120 entries", () => {
    // Acceptance criterion: registry covers chrome essentials, menu predefined,
    // common actions, notification, files, and tray defaults.
    expect(iconCount()).toBeGreaterThanOrEqual(120);
  });

  it("includes chrome essentials", () => {
    for (const name of ["min", "max", "close", "restore", "chevron-down"]) {
      expect(registry[name]).toBeDefined();
    }
  });

  it("includes menu predefined items", () => {
    for (const name of ["copy", "cut", "paste", "select-all", "undo", "redo", "quit"]) {
      expect(registry[name]).toBeDefined();
    }
  });
});

describe("resolve()", () => {
  it("throws on unknown icon names", () => {
    expect(() => resolve("not-a-real-icon", "mac")).toThrow(/unknown icon/);
  });

  it("returns the SF Pro font entry on mac when the font is present", () => {
    mockedHasSfPro.mockReturnValue(true);
    const result = resolve("search", "mac");
    expect(result.kind).toBe("font");
    expect(result.family).toBe("SF Pro Text");
    expect(result.char?.length).toBeGreaterThan(0);
  });

  it("falls back to the Phosphor SVG on mac when SF Pro is missing", () => {
    mockedHasSfPro.mockReturnValue(false);
    const result = resolve("search", "mac");
    expect(result.kind).toBe("svg");
    expect(result.source).toMatch(/^phosphor:/);
  });

  it("returns the Segoe Fluent Icons entry on Windows when the font is present", () => {
    mockedHasSegoeFluentIcons.mockReturnValue(true);
    const result = resolve("close", "win");
    expect(result.kind).toBe("font");
    expect(result.family).toBe("Segoe Fluent Icons");
  });

  it("falls back to the bundled sprite on Windows when Segoe Fluent is missing", () => {
    mockedHasSegoeFluentIcons.mockReturnValue(false);
    // `close` is chrome-essential — its win fallback should be the bundled
    // sprite, not a peer-dep specifier.
    const result = resolve("close", "win");
    expect(result.kind).toBe("svg");
    expect(result.source).toMatch(/^sprite:/);
    expect(spriteIdOf(result.source)).toBe("close");
  });

  it("returns the Adwaita SVG on linux for icons that have one", () => {
    const result = resolve("search", "linux");
    expect(result.kind).toBe("svg");
    expect(result.source).toBe("adwaita:system-search-symbolic");
  });

  it("respects allowSystemFont=false", () => {
    mockedHasSfPro.mockReturnValue(true);
    const result = resolve("search", "mac", { allowSystemFont: false });
    expect(result.kind).toBe("svg");
  });

  it("returns the generic Lucide SVG when platform is generic", () => {
    const result = resolve("search", "generic");
    expect(result.kind).toBe("svg");
    expect(result.source).toBe("lucide:search");
  });
});

describe("spriteIdOf()", () => {
  it("extracts the sprite id from a sprite: source", () => {
    expect(spriteIdOf("sprite:close")).toBe("close");
  });

  it("returns null for non-sprite sources", () => {
    expect(spriteIdOf("phosphor:search-regular")).toBeNull();
    expect(spriteIdOf("lucide:search")).toBeNull();
    expect(spriteIdOf(undefined)).toBeNull();
  });
});
