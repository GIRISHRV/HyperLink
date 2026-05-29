import { test, expect } from "@playwright/test";

test.describe("Send Flow Smoke", () => {
  test.use({ storageState: "e2e/.auth/user-chromium.json" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/send");
  });

  test("loads the send page shell", async ({ page }) => {
    await expect(page.locator('[data-testid="send-page"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="send-main-panel"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="send-connection-details"]')).toHaveCount(1);
    await expect(page.getByRole("heading", { name: /send file/i })).toHaveCount(1);
  });

  test("opens connection details and exposes the visualizer", async ({ page }) => {
    const detailsSummary = page.locator('[data-testid="send-connection-details"] summary').first();
    await expect(detailsSummary).toHaveCount(1);
    await detailsSummary.click();
    await expect(page.locator('[data-testid="radar-visualizer"]')).toHaveCount(1);
  });

  test("shows the file input and transfer controls", async ({ page }) => {
    await expect(page.locator('[data-testid="send-file-workspace"]')).toHaveCount(1);
    // The real file input is visually hidden; assert it exists and the visible drop zone is present
    await expect(page.locator('[data-testid="file-input"]').first()).toHaveCount(1);
    await expect(page.locator('[data-testid="send-control-panel"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="initiate-transfer-button"]')).toHaveCount(1);
  });
});
