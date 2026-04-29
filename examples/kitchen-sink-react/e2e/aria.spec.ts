import { expect, test } from "@playwright/test";

test("MenuBar ARIA tree", async ({ page }) => {
  // /menu was removed; the menubar renders on every AppLayout-wrapped route.
  await page.goto("/");
  await expect(page.getByRole("menubar")).toMatchAriaSnapshot();
});

test("Titlebar ARIA tree", async ({ page }) => {
  await page.goto("/states/titlebar");
  await expect(page.locator("[data-nui-titlebar]")).toMatchAriaSnapshot();
});
