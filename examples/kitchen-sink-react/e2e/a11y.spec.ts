import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  "/",
  "/chrome",
  "/tray",
  "/theme",
  "/primitives/icons",
  "/primitives/inputs",
  "/primitives/display",
  "/primitives/containers",
  "/mini/notes",
  "/states/titlebar",
];

for (const path of pages) {
  test(`a11y on ${path}`, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}
