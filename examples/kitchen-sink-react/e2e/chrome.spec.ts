import { expect, test } from "@playwright/test";

test.describe("chrome modes", () => {
  test("native chrome route renders without custom titlebar nodes", async ({ page }) => {
    await page.goto("/chrome/native");
    await expect(page.locator("[data-nui-chrome=native]")).toBeVisible();
    await expect(page.locator("[data-nui-titlebar]")).toHaveCount(0);
  });

  test("custom chrome route renders titlebar with controls", async ({ page }) => {
    await page.goto("/chrome/custom");
    await expect(page.locator("[data-nui-titlebar]")).toBeVisible();
    await expect(page.locator("[data-nui-window-control=close]")).toBeVisible();
  });
});
