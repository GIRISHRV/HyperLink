import { test, expect } from "@playwright/test";

test.describe("Receive Flow Smoke", () => {
  test.use({ storageState: "e2e/.auth/user-chromium.json" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/receive");
  });

  test("loads the receive page shell", async ({ page }) => {
    await expect(page.locator('[data-testid="receive-page"]')).toHaveCount(1);
    await expect(page.getByRole("heading", { name: /receive file/i })).toHaveCount(1);
    await expect(page.locator('[data-testid="receive-identity-panel"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="receive-inbox-panel"]')).toHaveCount(1);
  });

  test("opens connection details and exposes the visualizer", async ({ page }) => {
    const detailsSummary = page
      .locator('[data-testid="receive-connection-details"] summary')
      .first();
    await expect(detailsSummary).toHaveCount(1);
    await detailsSummary.click();
    await expect(page.locator('[data-testid="radar-visualizer"]')).toHaveCount(1);
  });

  test("shows the inbox and connection details surfaces", async ({ page }) => {
    await expect(page.locator('[data-testid="receive-inbox-column"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="receive-connection-details"]')).toHaveCount(1);
  });
});
