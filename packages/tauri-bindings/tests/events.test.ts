import { describe, expect, it, vi, beforeEach } from "vitest";

const { listenMock } = vi.hoisted(() => ({ listenMock: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: listenMock }));

import {
  EVENTS,
  onAccentChanged,
  onCaptionHover,
  onChromeChanged,
  onContrastChanged,
  onMenuAction,
  onReducedMotionChanged,
  onThemeChanged,
  onTrayAction,
} from "../src/events";

beforeEach(() => {
  listenMock.mockReset();
  listenMock.mockResolvedValue(() => {});
});

describe("event topic constants", () => {
  it("matches the design-doc topic strings exactly", () => {
    expect(EVENTS).toEqual({
      themeChanged: "native-ui://theme-changed",
      accentChanged: "native-ui://accent-changed",
      contrastChanged: "native-ui://contrast-changed",
      reducedMotionChanged: "native-ui://reduced-motion-changed",
      chromeChanged: "native-ui://chrome-changed",
      captionHover: "native-ui://caption-hover",
      menuAction: "native-ui://menu-action",
      trayAction: "native-ui://tray-action",
    });
  });
});

describe("typed listen helpers", () => {
  it.each([
    ["onThemeChanged", onThemeChanged, EVENTS.themeChanged],
    ["onAccentChanged", onAccentChanged, EVENTS.accentChanged],
    ["onContrastChanged", onContrastChanged, EVENTS.contrastChanged],
    ["onReducedMotionChanged", onReducedMotionChanged, EVENTS.reducedMotionChanged],
    ["onChromeChanged", onChromeChanged, EVENTS.chromeChanged],
    ["onCaptionHover", onCaptionHover, EVENTS.captionHover],
    ["onMenuAction", onMenuAction, EVENTS.menuAction],
    ["onTrayAction", onTrayAction, EVENTS.trayAction],
  ])("%s passes the right topic to listen()", async (_name, helper, topic) => {
    const handler = vi.fn();
    await (helper as (h: typeof handler) => Promise<unknown>)(handler);
    expect(listenMock).toHaveBeenCalledWith(topic, handler);
  });
});
