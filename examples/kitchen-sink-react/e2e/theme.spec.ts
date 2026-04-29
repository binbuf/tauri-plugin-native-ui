import { expect, test } from "@playwright/test";

test("theme toggle reflects in readout", async ({ page }) => {
  await page.goto("/theme");
  await page.getByRole("button", { name: /toggle theme/i }).click();
  await expect(page.locator("[data-nui-theme-readout]")).toContainText(/dark|light/i);
});

test("accent change updates css variable", async ({ page }) => {
  await page.goto("/theme");
  await page.getByRole("button", { name: /accent/i }).first().click();
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--nui-accent").trim(),
  );
  expect(accent.length).toBeGreaterThan(0);
});
