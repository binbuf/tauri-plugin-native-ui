import { expect, test } from "@playwright/test";

test("bootstrap completes under 30ms", async ({ page }) => {
  await page.goto("/");
  const duration = await page.evaluate(
    () => performance.getEntriesByName("nui-bootstrap")[0]?.duration,
  );
  expect(duration).toBeDefined();
  expect(duration).toBeLessThan(30);
});

test("theme change to DOM repaint under 40ms", async ({ page }) => {
  await page.goto("/theme");
  const duration = await page.evaluate(async () => {
    performance.mark("nui-theme-start");
    document.documentElement.setAttribute("data-nui-theme", "dark");
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    performance.mark("nui-theme-end");
    return performance.measure("nui-theme", "nui-theme-start", "nui-theme-end").duration;
  });
  expect(duration).toBeLessThan(40);
});
