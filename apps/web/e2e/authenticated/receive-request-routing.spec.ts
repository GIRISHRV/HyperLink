import { test, expect, type Locator, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SENDER_AUTH = path.resolve(__dirname, "../.auth/user-chromium.json");
const RECEIVER_AUTH = path.resolve(__dirname, "../.auth/receiver-chromium.json");

interface StorageState {
  cookies?: Array<{
    name?: string;
    value?: string;
  }>;
}

interface AuthCookiePayload {
  access_token?: string;
  user?: {
    id?: string;
  };
}

interface AuthSession {
  accessToken: string;
  userId: string;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Buffer.from(padded, "base64").toString("utf8");
}

async function readAuthSession(storageStatePath: string): Promise<AuthSession> {
  const raw = await readFile(storageStatePath, "utf8");
  const storageState = JSON.parse(raw) as StorageState;

  const authCookie = storageState.cookies?.find(
    (cookie) => cookie.name?.startsWith("sb-") && cookie.name?.endsWith("-auth-token")
  );

  if (!authCookie?.value) {
    throw new Error(`Missing auth token cookie in ${storageStatePath}`);
  }

  const encodedPayload = authCookie.value.startsWith("base64-")
    ? authCookie.value.slice("base64-".length)
    : authCookie.value;

  let decodedPayload: string;
  try {
    decodedPayload = decodeBase64Url(encodedPayload);
  } catch {
    decodedPayload = decodeURIComponent(encodedPayload);
  }

  const token = JSON.parse(decodedPayload) as AuthCookiePayload;
  const accessToken = token.access_token;
  const userId = token.user?.id;

  if (!accessToken || !userId) {
    throw new Error(`Invalid auth payload in ${storageStatePath}`);
  }

  return { accessToken, userId };
}

function createAuthedClient(accessToken: string): SupabaseClient {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

async function clearPendingRequests(
  receiverClient: SupabaseClient,
  senderUserId: string,
  receiverUserId: string
): Promise<void> {
  const { error } = await receiverClient
    .from("receive_requests")
    .update({
      status: "rejected",
      responded_at: new Date().toISOString(),
    })
    .eq("requester_user_id", senderUserId)
    .eq("target_user_id", receiverUserId)
    .eq("status", "pending");

  if (error) {
    throw new Error(`Failed to clear pending requests: ${error.message}`);
  }
}

async function createReceiveRequest(
  senderClient: SupabaseClient,
  receiverUserId: string,
  message: string
): Promise<void> {
  const { data, error } = await senderClient.rpc("create_receive_request", {
    p_target_user_id: receiverUserId,
    p_message: message,
  });

  if (error) {
    throw new Error(`Failed to create receive request: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || row.target_user_id !== receiverUserId) {
    throw new Error("Unexpected receive request payload");
  }
}

async function savePeerForRouting(
  senderClient: SupabaseClient,
  receiverUserId: string
): Promise<void> {
  const { error } = await senderClient.rpc("upsert_saved_peer", {
    p_peer_user_id: receiverUserId,
    p_last_known_peer_id: null,
    p_last_known_mode: "receive",
  });

  if (error) {
    throw new Error(`Failed to save peer for routing: ${error.message}`);
  }
}

async function waitForLatestPendingRequestId(
  senderClient: SupabaseClient,
  senderUserId: string,
  receiverUserId: string
): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { data, error } = await senderClient
      .from("receive_requests")
      .select("id")
      .eq("requester_user_id", senderUserId)
      .eq("target_user_id", receiverUserId)
      .eq("status", "pending")
      .order("requested_at", { ascending: false })
      .limit(1);

    if (error) {
      throw new Error(`Failed to resolve pending request id: ${error.message}`);
    }

    const requestId = data?.[0]?.id;
    if (requestId) {
      return requestId;
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
  }

  throw new Error("Pending receive request was not created in time");
}

async function markPendingRequestExpired(
  receiverClient: SupabaseClient,
  requestId: string,
  receiverUserId: string
): Promise<void> {
  const { error } = await receiverClient
    .from("receive_requests")
    .update({
      status: "expired",
      responded_at: new Date().toISOString(),
    })
    .eq("id", requestId)
    .eq("target_user_id", receiverUserId)
    .eq("status", "pending");

  if (error) {
    throw new Error(`Failed to mark request expired: ${error.message}`);
  }
}

async function openSavedPeerRow(page: Page, receiverUserId: string): Promise<Locator> {
  await page.goto("/saved", { waitUntil: "domcontentloaded" });

  const row = page
    .locator('[data-testid="saved-peer-row"]')
    .filter({ hasText: receiverUserId.slice(0, 8) })
    .first();

  await row.waitFor({ state: "attached", timeout: 30_000 });
  return row;
}

async function expectSenderRedirectedToSend(
  page: Page,
  userId: string,
  source: string = "request"
) {
  await page.waitForURL(
    (url) => {
      const parsed = new URL(url.toString());
      return (
        parsed.pathname === "/send" &&
        parsed.searchParams.get("userId") === userId &&
        parsed.searchParams.get("source") === source
      );
    },
    { timeout: 30_000 }
  );
}

test.describe("Receive request routing", () => {
  test.describe.configure({ mode: "serial" });

  let senderSession: AuthSession;
  let receiverSession: AuthSession;
  let senderClient: SupabaseClient;
  let receiverClient: SupabaseClient;

  test.beforeAll(async () => {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
    }

    senderSession = await readAuthSession(SENDER_AUTH);
    receiverSession = await readAuthSession(RECEIVER_AUTH);
    senderClient = createAuthedClient(senderSession.accessToken);
    receiverClient = createAuthedClient(receiverSession.accessToken);
  });

  test("routes sender from a non-saved page when receiver accepts", async ({ browser }) => {
    const senderContext = await browser.newContext({ storageState: SENDER_AUTH });
    const receiverContext = await browser.newContext({ storageState: RECEIVER_AUTH });

    try {
      const senderPage = await senderContext.newPage();
      const receiverPage = await receiverContext.newPage();

      await senderPage.goto("/dashboard", { waitUntil: "domcontentloaded" });
      await receiverPage.goto("/history", { waitUntil: "domcontentloaded" });

      await clearPendingRequests(receiverClient, senderSession.userId, receiverSession.userId);
      await createReceiveRequest(
        senderClient,
        receiverSession.userId,
        `Routing context check ${Date.now()}`
      );

      await receiverPage.getByRole("dialog", { name: /incoming receive request/i }).waitFor({
        state: "attached",
        timeout: 20_000,
      });

      await receiverPage.getByRole("button", { name: /open receive/i }).click();

      await receiverPage.waitForURL(
        (url) => {
          const parsed = new URL(url.toString());
          return parsed.pathname === "/receive";
        },
        { timeout: 30_000 }
      );

      const receiverUrl = new URL(receiverPage.url());
      expect(receiverUrl.searchParams.get("requested")).toBe("1");

      await expectSenderRedirectedToSend(senderPage, receiverSession.userId);
    } finally {
      await senderContext.close();
      await receiverContext.close();
    }
  });

  test("routes sender after tab visibility changes before response arrives", async ({
    browser,
  }) => {
    const senderContext = await browser.newContext({ storageState: SENDER_AUTH });
    const receiverContext = await browser.newContext({ storageState: RECEIVER_AUTH });

    try {
      const senderPage = await senderContext.newPage();
      const receiverPage = await receiverContext.newPage();

      await senderPage.goto("/history", { waitUntil: "domcontentloaded" });
      await receiverPage.goto("/dashboard", { waitUntil: "domcontentloaded" });

      await clearPendingRequests(receiverClient, senderSession.userId, receiverSession.userId);
      await createReceiveRequest(
        senderClient,
        receiverSession.userId,
        `Visibility-state routing check ${Date.now()}`
      );

      await receiverPage.getByRole("dialog", { name: /incoming receive request/i }).waitFor({
        state: "attached",
        timeout: 20_000,
      });

      await senderPage.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "hidden",
        });
        Object.defineProperty(document, "hidden", {
          configurable: true,
          get: () => true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });

      await receiverPage.getByRole("button", { name: /open receive/i }).click();

      await senderPage.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          configurable: true,
          get: () => "visible",
        });
        Object.defineProperty(document, "hidden", {
          configurable: true,
          get: () => false,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });

      await expectSenderRedirectedToSend(senderPage, receiverSession.userId);
    } finally {
      await senderContext.close();
      await receiverContext.close();
    }
  });

  test("routes sender from saved page when receiver accepts", async ({ browser }) => {
    const senderContext = await browser.newContext({ storageState: SENDER_AUTH });
    const receiverContext = await browser.newContext({ storageState: RECEIVER_AUTH });

    try {
      const senderPage = await senderContext.newPage();
      const receiverPage = await receiverContext.newPage();

      await clearPendingRequests(receiverClient, senderSession.userId, receiverSession.userId);
      await savePeerForRouting(senderClient, receiverSession.userId);

      const targetRow = await openSavedPeerRow(senderPage, receiverSession.userId);
      await receiverPage.goto("/dashboard", { waitUntil: "domcontentloaded" });

      await targetRow.getByRole("button", { name: /request receive/i }).click();
      await targetRow.getByRole("button", { name: /requested/i }).waitFor({
        state: "attached",
        timeout: 10_000,
      });

      await receiverPage
        .getByRole("dialog", { name: /incoming receive request/i })
        .waitFor({ state: "attached", timeout: 20_000 });

      await receiverPage.getByRole("button", { name: /open receive/i }).click();
      await expectSenderRedirectedToSend(senderPage, receiverSession.userId, "saved");
    } finally {
      await senderContext.close();
      await receiverContext.close();
    }
  });

  test("keeps sender on saved page when receiver rejects", async ({ browser }) => {
    const senderContext = await browser.newContext({ storageState: SENDER_AUTH });
    const receiverContext = await browser.newContext({ storageState: RECEIVER_AUTH });

    try {
      const senderPage = await senderContext.newPage();
      const receiverPage = await receiverContext.newPage();

      await clearPendingRequests(receiverClient, senderSession.userId, receiverSession.userId);
      await savePeerForRouting(senderClient, receiverSession.userId);

      const targetRow = await openSavedPeerRow(senderPage, receiverSession.userId);
      await receiverPage.goto("/dashboard", { waitUntil: "domcontentloaded" });

      await targetRow.getByRole("button", { name: /request receive/i }).click();
      await receiverPage
        .getByRole("dialog", { name: /incoming receive request/i })
        .waitFor({ state: "attached", timeout: 20_000 });

      await receiverPage.getByRole("button", { name: /decline/i }).click();

      await expect(senderPage).toHaveURL(/\/saved/);
      await expect(targetRow.getByRole("button", { name: /request receive/i })).toBeEnabled({
        timeout: 15_000,
      });
    } finally {
      await senderContext.close();
      await receiverContext.close();
    }
  });

  test("keeps sender on saved page when request expires", async ({ browser }) => {
    const senderContext = await browser.newContext({ storageState: SENDER_AUTH });
    const receiverContext = await browser.newContext({ storageState: RECEIVER_AUTH });

    try {
      const senderPage = await senderContext.newPage();
      const receiverPage = await receiverContext.newPage();

      await clearPendingRequests(receiverClient, senderSession.userId, receiverSession.userId);
      await savePeerForRouting(senderClient, receiverSession.userId);

      const targetRow = await openSavedPeerRow(senderPage, receiverSession.userId);
      await receiverPage.goto("/dashboard", { waitUntil: "domcontentloaded" });

      await targetRow.getByRole("button", { name: /request receive/i }).click();
      await targetRow.getByRole("button", { name: /requested/i }).waitFor({
        state: "attached",
        timeout: 10_000,
      });

      const pendingRequestId = await waitForLatestPendingRequestId(
        senderClient,
        senderSession.userId,
        receiverSession.userId
      );
      await markPendingRequestExpired(receiverClient, pendingRequestId, receiverSession.userId);

      await expect(senderPage).toHaveURL(/\/saved/);
      await expect(targetRow.getByRole("button", { name: /request receive/i })).toBeEnabled({
        timeout: 15_000,
      });
    } finally {
      await senderContext.close();
      await receiverContext.close();
    }
  });
});
