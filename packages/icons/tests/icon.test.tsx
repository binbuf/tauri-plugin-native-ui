import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";

// Same rationale as `resolve.test.ts` — jsdom has no `document.fonts`, so
// we control the font-availability functions directly.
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

import { Icon } from "../src/react/Icon";
import { hasSegoeFluentIcons, hasSfPro } from "../src/detect";

const mockedHasSfPro = vi.mocked(hasSfPro);
const mockedHasSegoeFluentIcons = vi.mocked(hasSegoeFluentIcons);

beforeEach(() => {
  mockedHasSfPro.mockReturnValue(false);
  mockedHasSegoeFluentIcons.mockReturnValue(false);
  // Mirror the dataset attribute the React adapter's `bootstrap()` writes.
  document.documentElement.dataset.platform = "macos";
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete document.documentElement.dataset.platform;
});

describe("<Icon>", () => {
  it("renders the named icon without throwing on each platform", () => {
    for (const platform of ["mac", "win", "linux", "generic"] as const) {
      const { container } = render(<Icon name="search" platform={platform} />);
      expect(container.firstChild).toBeTruthy();
      cleanup();
    }
  });

  it("sets aria-hidden when no aria-label is provided", () => {
    const { container } = render(<Icon name="search" />);
    const node = container.firstChild as HTMLElement;
    expect(node.getAttribute("aria-hidden")).toBe("true");
    expect(node.hasAttribute("role")).toBe(false);
  });

  it('sets role="img" when aria-label is provided', () => {
    const { container } = render(<Icon name="search" aria-label="Search" />);
    const node = container.firstChild as HTMLElement;
    expect(node.getAttribute("role")).toBe("img");
    expect(node.getAttribute("aria-label")).toBe("Search");
    expect(node.hasAttribute("aria-hidden")).toBe(false);
  });

  it("renders a font span when SF Pro is available on mac", () => {
    mockedHasSfPro.mockReturnValue(true);
    const { container } = render(<Icon name="search" platform="mac" />);
    const node = container.firstChild as HTMLElement;
    expect(node.tagName.toLowerCase()).toBe("span");
    expect(node.className).toContain("nui-icon-font");
    expect(node.style.fontFamily).toMatch(/SF Pro Text/);
  });

  it("renders an svg with <use> for a sprite-backed chrome icon", () => {
    const { container } = render(<Icon name="close" platform="mac" />);
    const svg = container.firstChild as SVGElement;
    expect(svg.tagName.toLowerCase()).toBe("svg");
    const use = svg.querySelector("use");
    expect(use).toBeTruthy();
    expect(use?.getAttribute("href")).toBe("#nui-icon-close");
  });

  it("respects data-platform-override on a wrapping element", async () => {
    const { container, findByTestId } = render(
      <div data-platform-override="generic">
        <Icon name="search" />
      </div>,
    );
    // The override is read via `useEffect` after mount, so we wait for the
    // component to settle before asserting the SVG's `data-source`.
    const svg = container.querySelector("svg");
    expect(svg).toBeTruthy();
    // Force a microtask flush by querying again — the resolver re-runs on
    // the override state update.
    await Promise.resolve();
    void findByTestId; // unused; kept for clarity that we may need it later
    const settled = container.querySelector("svg");
    expect(settled?.getAttribute("data-source")).toBe("lucide:search");
  });

  it("default platform reads from <html data-platform>", () => {
    document.documentElement.dataset.platform = "windows";
    const { container } = render(<Icon name="close" />);
    const svg = container.firstChild as SVGElement;
    expect(svg.querySelector("use")?.getAttribute("href")).toBe("#nui-icon-close");
  });
});
