import { test, expect } from "@playwright/test";

test.describe("Saved Peers Page (authenticated)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/saved", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("domcontentloaded");
  });

  test("loads the saved peers page", async ({ page }) => {
    await expect(page).toHaveURL("/saved");
  });

  test("shows 'Saved Peers' heading", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Saved Peers", exact: true })).toBeVisible();
  });

  test("shows refresh action", async ({ page }) => {
    await expect(page.getByRole("button", { name: /refresh/i })).toBeVisible();
  });

  test("shows either saved peer rows or empty state", async ({ page }) => {
    const emptyHeading = page.getByRole("heading", { name: /no saved peers yet|no matches/i });
    const peerRow = page.locator('[data-testid="saved-peer-row"]').first();
    await expect(emptyHeading.or(peerRow)).toBeVisible({ timeout: 10_000 });
  });

  test("authentication state persists across page refresh", async ({ page }) => {
    await expect(page).toHaveURL("/saved");
    await expect(page.getByRole("heading", { name: "Saved Peers", exact: true })).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });

    await expect(page).toHaveURL("/saved");
    await expect(page.getByRole("heading", { name: "Saved Peers", exact: true })).toBeVisible({
      timeout: 10_000,
    });
  });
});
