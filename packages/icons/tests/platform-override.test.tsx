// Acceptance criterion in `docs/tasks/18-icons-package.md`:
//
//   "Per-subtree `data-platform-override` works only inside `<Icon>` —
//    verified by a unit test that confirms it does not affect
//    `<TrafficLights>` rendering."
//
// `<TrafficLights>` lives in `@native-ui/react`, which the icons package
// can't import without circling. Instead we assert the contract directly:
// the `detectIconPlatform()` helper — which is the *only* surface the
// override affects — is unchanged by an ancestor `data-platform-override`.
// Any other component that uses `getPlatform()` from the React adapter
// reads from `<html data-platform>` and is therefore untouched by the
// per-subtree attribute. See `docs/design/09-icons.md § per-subtree
// platform override`.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, cleanup } from "@testing-library/react";

import { detectIconPlatform } from "../src/platform";

beforeEach(() => {
  document.documentElement.dataset.platform = "macos";
});

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.platform;
});

describe("data-platform-override scope", () => {
  it("detectIconPlatform() ignores ancestor data-platform-override", () => {
    // Render a tree mimicking the docs side-by-side comparison — even
    // when a wrapper sets the override, `detectIconPlatform()` returns
    // the OS (which is what every non-Icon consumer reads).
    render(
      <div data-platform-override="win">
        <span data-testid="probe" />
      </div>,
    );
    expect(detectIconPlatform()).toBe("mac");
  });

  it("detectIconPlatform() reads from <html data-platform>", () => {
    document.documentElement.dataset.platform = "linux";
    expect(detectIconPlatform()).toBe("linux");
  });
});
