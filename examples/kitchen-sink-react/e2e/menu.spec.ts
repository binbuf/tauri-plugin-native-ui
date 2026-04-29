import { expect, test } from "@playwright/test";

test.describe("MenuBar", () => {
  test("arrow key navigation moves focus across top-level items", async ({ page }) => {
    // /menu was removed; the menubar renders on every AppLayout-wrapped route.
    await page.goto("/");
    const menubar = page.getByRole("menubar");
    await menubar.focus();
    await page.keyboard.press("ArrowRight");
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-nui-menu-item-id"));
    expect(focused).toBeTruthy();
  });

  test("type-ahead jumps to matching item", async ({ page }) => {
    // /menu was removed; the menubar renders on every AppLayout-wrapped route.
    await page.goto("/");
    await page.getByRole("menubar").focus();
    await page.keyboard.type("v");
    await expect(page.getByRole("menuitem", { name: /^view/i })).toBeFocused();
  });

  test("Esc closes open submenu and returns focus to opener", async ({ page }) => {
    // /menu was removed; the menubar renders on every AppLayout-wrapped route.
    await page.goto("/");
    await page.getByRole("menuitem", { name: /^file/i }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: /^file/i })).toBeFocused();
  });

  test("hover swaps open menu after click", async ({ page }) => {
    // /menu was removed; the menubar renders on every AppLayout-wrapped route.
    await page.goto("/");
    await page.getByRole("menuitem", { name: /^file/i }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("menuitem", { name: /^edit/i }).hover();
    await expect(page.getByRole("menuitem", { name: /undo/i })).toBeVisible();
  });

  test("clicking outside the menubar closes the open menu", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("menuitem", { name: /^file/i }).click();
    await expect(page.getByRole("menuitem", { name: /^new$/i })).toBeVisible();
    await page.locator("main.main-content").click({ position: { x: 50, y: 50 } });
    await expect(page.getByRole("menuitem", { name: /^new$/i })).not.toBeVisible();
  });

  test("clicking the open top-level trigger closes the menu", async ({ page }) => {
    await page.goto("/");
    const fileTrigger = page.getByRole("menuitem", { name: /^file/i });
    await fileTrigger.click();
    await expect(page.getByRole("menuitem", { name: /^new$/i })).toBeVisible();
    await fileTrigger.click();
    await expect(page.getByRole("menuitem", { name: /^new$/i })).not.toBeVisible();
  });

  test("clicking a sibling top-level trigger switches the open menu", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("menuitem", { name: /^file/i }).click();
    await expect(page.getByRole("menuitem", { name: /^new$/i })).toBeVisible();
    await page.getByRole("menuitem", { name: /^edit/i }).click();
    await expect(page.getByRole("menuitem", { name: /undo/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /^new$/i })).not.toBeVisible();
  });
});

test.describe("App-icon system menu", () => {
  // Win32 convention: the app icon's system menu (Restore / Move / Size /
  // Minimize / Maximize / Close) is a right-click-only context menu. Hover
  // and left-click must NOT open it — that would put the system menu on the
  // same hover-roving footing as regular menubar items, which it isn't.

  const appIcon = '[data-nui-menu-item-id="__nui_system__"]';

  test("right-click opens the system menu", async ({ page }) => {
    await page.goto("/");
    await page.locator(appIcon).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /^move$/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /^size$/i })).toBeVisible();
  });

  test("left-click does not open the system menu", async ({ page }) => {
    await page.goto("/");
    await page.locator(appIcon).click();
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).not.toBeVisible();
  });

  test("hover does not switch to the system menu while another menu is open", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("menuitem", { name: /^file/i }).click();
    await page.locator(appIcon).hover();
    // File menu still showing — system menu is NOT hover-activated.
    await expect(page.getByRole("menuitem", { name: /^new$/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).not.toBeVisible();
  });

  test("Esc closes the system menu", async ({ page }) => {
    await page.goto("/");
    await page.locator(appIcon).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).not.toBeVisible();
  });

  test("clicking outside closes the system menu", async ({ page }) => {
    await page.goto("/");
    await page.locator(appIcon).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).toBeVisible();
    await page.locator("main.main-content").click({ position: { x: 50, y: 50 } });
    await expect(page.getByRole("menuitem", { name: /^restore$/i })).not.toBeVisible();
  });
});
