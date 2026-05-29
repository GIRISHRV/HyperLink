import { createClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;

function cookieNameForUrl(url?: string) {
  if (!url) return "sb-auth-token";
  try {
    const host = new URL(url).hostname.split(".")[0];
    return `sb-${host}-auth-token`;
  } catch {
    return "sb-auth-token";
  }
}

export async function ensureUserAndSetSessionInBrowser(
  page: Page,
  email: string,
  password: string
) {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment"
    );
  }

  // If no service role key is present, bail (caller should fallback to UI flow)
  if (!serviceRoleKey) return false;

  // Admin client with service role key to create user if needed
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

  try {
    // Try to create the user; if it exists, ignore error
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      // optional: add metadata to mark as test user
    });
  } catch (err: any) {
    // Supabase returns 400 if user exists; ignore
    const message = String(err?.message || err);
    if (
      !message.toLowerCase().includes("already exists") &&
      !message.toLowerCase().includes("user already registered")
    ) {
      // Log and continue — tests may still attempt UI fallback
      // eslint-disable-next-line no-console
      console.warn("[e2e] createUser warning:", message);
    }
  }

  // Sign in via anon client to get a session object we can bake into storage/cookie
  const client = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data?.session) {
    // Could not sign in programmatically
    // eslint-disable-next-line no-console
    console.warn("[e2e] programmatic sign-in failed:", error);
    return false;
  }

  const session = data.session;

  // Construct a cookie value matching supabase-js server cookie format: base64-<json>
  const tokenObj = {
    access_token: session.access_token,
    token_type: "bearer",
    expires_in: session.expires_in ?? 3600,
    expires_at: Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600),
    refresh_token: session.refresh_token,
    user: session.user,
  };

  const serialized = `base64-${Buffer.from(JSON.stringify(tokenObj)).toString("base64")}`;

  // Set cookie in the browser context so server-side middleware can read it
  const cookieName = cookieNameForUrl(supabaseUrl);
  await page.context().addCookies([
    {
      name: cookieName,
      value: serialized,
      domain: "localhost",
      path: "/",
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    },
  ]);

  // Also populate localStorage key used by client-side supabase (helps client SDK)
  const storageVal = JSON.stringify({ currentSession: session, user: session.user });
  await page.evaluate(
    ({ storageVal }) => {
      try {
        localStorage.setItem("supabase.auth.token", storageVal);
      } catch {
        // ignore
      }
    },
    { storageVal }
  );

  return true;
}

export default ensureUserAndSetSessionInBrowser;
