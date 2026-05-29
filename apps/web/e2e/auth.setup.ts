import { test as setup, expect } from "@playwright/test";
import { ensureUserAndSetSessionInBrowser } from "./helpers/programmatic-auth";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const senderFile = (browserName: string) => path.join(__dirname, `.auth/user-${browserName}.json`);
const receiverFile = (browserName: string) =>
  path.join(__dirname, `.auth/receiver-${browserName}.json`);

setup("authenticate sender", async ({ page, context, browserName }) => {
  const email = process.env.E2E_TEST_EMAIL;
  const password = process.env.E2E_TEST_PASSWORD;

  if (!email || !password) {
    throw new Error("E2E_TEST_EMAIL and E2E_TEST_PASSWORD must be set in .env.local");
  }

  // Clear any existing auth state first
  await context.clearCookies();
  await context.clearPermissions();

  // Clear localStorage and sessionStorage
  await page.goto("/");
  await page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();

    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }

    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  });

  await page.goto("/auth");
  const senderEmailInput = page.locator("#auth-email");
  await senderEmailInput.waitFor({ state: "visible", timeout: 30_000 });

  // Attempt programmatic auth if service role key is available (fast, reliable)
  const progOk = await ensureUserAndSetSessionInBrowser(page, email, password).catch(() => false);
  if (progOk) {
    // Save the authenticated state
    await page.context().storageState({ path: senderFile(browserName) });
    return;
  }

  // Fallback: UI-driven flow
  // Fill in credentials
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);

  // Submit the form
  await page.getByRole("button", { name: /sign in/i }).click();

  // If login fails (account missing), try to create the account (make setup idempotent)
  const loginError = page.locator("text=Invalid email or password");
  try {
    await expect(loginError).toHaveCount(1);
    // Switch to Create Account flow
    await page.getByRole("button", { name: /new here\? create account/i }).click();
    // Ensure password filled (some flows clear it)
    await page.locator("#auth-password").fill(password);
    await page.getByRole("button", { name: /Create Account/i }).click();
  } catch {
    // no visible login error — proceed
  }

  // Wait for redirect to dashboard after successful login/signup
  await page.waitForURL("/dashboard", { timeout: 30_000 });
  await expect(page).toHaveURL("/dashboard");

  // Save the authenticated state
  await page.context().storageState({ path: senderFile(browserName) });
});

setup("authenticate receiver", async ({ page, context, browserName }) => {
  const email = process.env.E2E_RECEIVER_EMAIL;
  const password = process.env.E2E_RECEIVER_PASSWORD;

  if (!email || !password) {
    throw new Error("E2E_RECEIVER_EMAIL and E2E_RECEIVER_PASSWORD must be set in the environment");
  }

  // Clear any existing auth state first
  await context.clearCookies();
  await context.clearPermissions();

  // Clear localStorage and sessionStorage
  await page.goto("/");
  await page.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();

    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }

    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  });

  // If the receiver env is the same as the sender, generate a unique receiver email
  let receiverEmail = email;
  if (!receiverEmail) receiverEmail = email; // keep type
  try {
    const senderEmail = process.env.E2E_TEST_EMAIL;
    if (receiverEmail === senderEmail) {
      // generate a unique alias using +receiver and a timestamp
      const parts = receiverEmail.split("@");
      if (parts.length === 2) {
        receiverEmail = `${parts[0]}+receiver.${Date.now()}@${parts[1]}`;
      } else {
        receiverEmail = `${receiverEmail}+receiver.${Date.now()}`;
      }
    }
  } catch {
    // ignore and use provided receiverEmail
  }

  await page.goto("/auth");
  const receiverEmailInput = page.locator("#auth-email");
  await receiverEmailInput.waitFor({ state: "visible", timeout: 30_000 });

  // Fill in credentials
  await page.locator("#auth-email").fill(receiverEmail as string);
  await page.locator("#auth-password").fill(password);

  // Attempt programmatic auth for receiver
  const progOkR = await ensureUserAndSetSessionInBrowser(
    page,
    receiverEmail as string,
    password
  ).catch(() => false);
  if (progOkR) {
    await page.context().storageState({ path: receiverFile(browserName) });
    return;
  }

  // Fallback: UI-driven flow
  // Try normal login
  await page.getByRole("button", { name: /sign in/i }).click();

  // If login fails (e.g. account doesn't exist yet), switch to Sign Up
  const errorMsg = page.locator("text=Invalid email or password");
  try {
    await expect(errorMsg).toHaveCount(1);
    // Account might not exist, let's sign up
    await page.getByRole("button", { name: /new here\? create account/i }).click();
    await page.locator("#auth-password").fill(password); // re-fill just in case
    await page.getByRole("button", { name: /Create Account/i }).click();
  } catch {
    // Did not fail normal login, proceed as usual
  }

  // Wait for redirect to dashboard after successful login/signup
  await page.waitForURL("/dashboard", { timeout: 15_000 });
  await expect(page).toHaveURL("/dashboard");

  // Save the authenticated state
  await page.context().storageState({ path: receiverFile(browserName) });
});
