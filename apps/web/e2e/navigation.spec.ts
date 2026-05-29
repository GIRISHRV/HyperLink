import { test, expect } from "@playwright/test";

test.describe("Navigation", () => {
  test("landing page → about page via 'How it Works' link", async ({ page, browserName }) => {
    // Firefox needs longer timeout for navigation
    const navigationTimeout = browserName === "firefox" ? 60_000 : 30_000;

    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Ensure the link exists before clicking; visibility can vary across viewports
    const link = page.getByRole("link", { name: /how it works/i }).first();
    await expect(link).toHaveCount(1);

    await link.click();

    // Wait for navigation without lifecycle events
    await expect(page).toHaveURL("/about", { timeout: navigationTimeout });

    await expect(page.getByRole("heading", { name: /how it works/i })).toBeVisible({
      timeout: 10_000,
    });
  });

  test("landing page → status page via 'Status' link", async ({ page, browserName }) => {
    // Firefox needs longer timeout for navigation
    const navigationTimeout = browserName === "firefox" ? 60_000 : 30_000;

    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Ensure the link exists before clicking
    const link = page.getByRole("link", { name: /status/i }).first();
    await expect(link).toHaveCount(1);

    await link.click();

    // Wait for navigation
    await expect(page).toHaveURL("/status", { timeout: navigationTimeout });

    await expect(page.locator("body")).toContainText(/signaling server/i, { timeout: 10_000 });
  });

  test("landing page → auth page via 'Login' link", async ({ page, browserName }) => {
    // Firefox needs longer timeout for navigation
    const navigationTimeout = browserName === "firefox" ? 60_000 : 30_000;

    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Ensure the link exists before clicking
    const link = page.getByRole("link", { name: /login/i }).first();
    await expect(link).toHaveCount(1);

    await link.click();

    // Wait for navigation
    await expect(page).toHaveURL("/auth", { timeout: navigationTimeout });

    // After navigation, ensure the auth email input exists in the DOM
    await expect(page.locator("#auth-email")).toHaveCount(1);
  });
});
