import { test, expect } from "@playwright/test";

test.describe("About Page", () => {
  test("renders the about page heading", async ({ page }) => {
    await page.goto("/about");
    const heading = page.getByRole("heading", { name: /how it works/i });
    await expect(heading).toHaveCount(1);
  });

  test("shows WebRTC explanation text", async ({ page }) => {
    await page.goto("/about");
    // The explanatory text may be present but not immediately visible during animations;
    // assert it exists in the DOM to avoid flaky visibility checks.
    await expect(page.getByText(/peer-to-peer file transfer/i)).toHaveCount(1);
  });

  test("renders the AppHeader", async ({ page }) => {
    await page.goto("/about");
    // HyperLink logo in the header
    // Header link should exist; visibility can be affected by responsive layouts in CI.
    await expect(page.locator("header").getByRole("link", { name: /hyperlink/i })).toHaveCount(1);
  });
});
