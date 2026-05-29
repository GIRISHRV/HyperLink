import { supabase } from "@/lib/supabase/client";
import { logger } from "@repo/utils";
import { withRetry } from "@/lib/utils/with-retry";

export type PeerPresenceMode = "idle" | "send" | "receive" | "busy";

export interface PeerPresence {
  user_id: string;
  active_peer_id: string | null;
  presence_mode: PeerPresenceMode;
  presence_updated_at: string | null;
  presence_session_id: string | null;
}

export const PEER_PRESENCE_STALE_MS = 45_000;

export interface UserProfile {
  id: string;
  user_id: string;
  display_name: string | null;
  avatar_icon: string;
  avatar_color: string;
  active_peer_id: string | null;
  presence_mode: PeerPresenceMode;
  presence_updated_at: string | null;
  presence_session_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpdateProfileData {
  display_name?: string;
  avatar_icon?: string;
  avatar_color?: string;
  active_peer_id?: string | null;
  presence_mode?: PeerPresenceMode;
  presence_updated_at?: string;
  presence_session_id?: string | null;
}

interface PeerPresenceRpcRow {
  user_id: string;
  active_peer_id: string | null;
  presence_mode: PeerPresenceMode;
  presence_updated_at: string | null;
  presence_session_id: string | null;
}

function normalizePeerPresenceRows(rows: unknown): PeerPresence[] {
  if (!Array.isArray(rows)) {
    return [];
  }

  return rows
    .filter((row): row is PeerPresenceRpcRow => {
      return (
        typeof row === "object" &&
        row !== null &&
        typeof (row as PeerPresenceRpcRow).user_id === "string" &&
        (((row as PeerPresenceRpcRow).active_peer_id ?? null) === null ||
          typeof (row as PeerPresenceRpcRow).active_peer_id === "string") &&
        typeof (row as PeerPresenceRpcRow).presence_mode === "string" &&
        (((row as PeerPresenceRpcRow).presence_updated_at ?? null) === null ||
          typeof (row as PeerPresenceRpcRow).presence_updated_at === "string") &&
        (((row as PeerPresenceRpcRow).presence_session_id ?? null) === null ||
          typeof (row as PeerPresenceRpcRow).presence_session_id === "string")
      );
    })
    .map((row) => ({
      user_id: row.user_id,
      active_peer_id: row.active_peer_id,
      presence_mode: row.presence_mode,
      presence_updated_at: row.presence_updated_at,
      presence_session_id: row.presence_session_id,
    }));
}

function normalizePeerPresenceRow(
  row: PeerPresenceRpcRow | PeerPresenceRpcRow[] | null
): PeerPresence | null {
  if (!row) {
    return null;
  }

  const first = Array.isArray(row) ? row[0] : row;
  if (!first) {
    return null;
  }

  return {
    user_id: first.user_id,
    active_peer_id: first.active_peer_id,
    presence_mode: first.presence_mode,
    presence_updated_at: first.presence_updated_at,
    presence_session_id: first.presence_session_id,
  };
}

export function isPeerPresenceFresh(
  presence: Pick<PeerPresence, "presence_updated_at"> | null,
  maxAgeMs: number = PEER_PRESENCE_STALE_MS
) {
  if (!presence?.presence_updated_at) {
    return false;
  }

  const updatedAtMs = new Date(presence.presence_updated_at).getTime();
  if (Number.isNaN(updatedAtMs)) {
    return false;
  }

  return Date.now() - updatedAtMs <= maxAgeMs;
}

/**
 * Get the current user's profile
 */
export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await withRetry(() =>
    supabase.from("user_profiles").select("*").eq("user_id", userId).single()
  );

  if (error) {
    // FINDING-020: Only auto-create on genuine "row not found" (PGRST116).
    // Any other error (network, auth, server) should propagate, not silently
    // create a profile, which would mask the underlying problem.
    if (error.code === "PGRST116") {
      // NOTE: We don't have the user's email here anymore, so we fallback to "User"
      return await createUserProfile(userId, "User");
    }
    throw error;
  }

  return data;
}

/**
 * Update the current user's profile
 */
export async function updateUserProfile(
  userId: string,
  updates: UpdateProfileData
): Promise<UserProfile | null> {
  // Try to update first. Since user_profiles are auto-created by a trigger on auth.users,
  // the profile should almost always exist.
  const { data, error } = await withRetry(() =>
    supabase.from("user_profiles").update(updates).eq("user_id", userId).select().single()
  );

  if (error) {
    // If it doesn't exist (PGRST116), try to insert it once.
    if (error.code === "PGRST116") {
      logger.debug({ userId }, "[PROFILE] Profile not found, attempting to create...");
      return await createUserProfile(userId, updates.display_name || "User");
    }
    logger.error(
      {
        code: error.code,
        message: error.message,
        details: error.details,
        userId,
      },
      "Error updating user profile"
    );
    throw error;
  }

  return data;
}

/**
 * Update live presence metadata for the current user.
 */
export async function updateUserPresence(
  userId: string,
  updates: {
    active_peer_id?: string | null;
    presence_mode?: PeerPresenceMode;
    presence_session_id?: string | null;
  }
): Promise<UserProfile | null> {
  return updateUserProfile(userId, {
    ...updates,
    presence_updated_at: new Date().toISOString(),
  });
}

/**
 * Resolve the latest public peer presence for a known user ID.
 */
export async function resolvePeerPresenceByUserId(userId: string): Promise<PeerPresence | null> {
  if (!userId) {
    return null;
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("get_peer_presence", {
      p_user_id: userId,
    })
  );

  if (error) {
    logger.warn({ error, userId }, "[PROFILE] Failed to resolve peer presence by user ID");
    return null;
  }

  return normalizePeerPresenceRow(data as PeerPresenceRpcRow | PeerPresenceRpcRow[] | null);
}

/**
 * Resolve latest public peer presence for many users in one request.
 */
export async function resolvePeerPresencesByUserIds(
  userIds: string[]
): Promise<Record<string, PeerPresence>> {
  const normalizedUserIds = Array.from(
    new Set(userIds.map((value) => value.trim()).filter(Boolean))
  );

  if (normalizedUserIds.length === 0) {
    return {};
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("get_peer_presences", {
      p_user_ids: normalizedUserIds,
    })
  );

  if (error) {
    logger.warn({ error }, "[PROFILE] Failed to resolve batch peer presences");

    // Backward-compatible fallback for environments missing get_peer_presences().
    const resolved = await Promise.all(
      normalizedUserIds.map(async (userId) => {
        const presence = await resolvePeerPresenceByUserId(userId);
        return [userId, presence] as const;
      })
    );

    const fallbackMap: Record<string, PeerPresence> = {};
    resolved.forEach(([userId, presence]) => {
      if (presence) {
        Object.assign(fallbackMap, { [userId]: presence });
      }
    });
    return fallbackMap;
  }

  const rows = normalizePeerPresenceRows(data);
  const nextMap: Record<string, PeerPresence> = {};
  rows.forEach((row) => {
    Object.assign(nextMap, { [row.user_id]: row });
  });
  return nextMap;
}

/**
 * Resolve the user behind a currently advertised peer ID.
 */
export async function resolvePeerPresenceByPeerId(peerId: string): Promise<PeerPresence | null> {
  if (!peerId) {
    return null;
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("resolve_peer_presence_by_peer_id", {
      p_peer_id: peerId,
    })
  );

  if (error) {
    logger.warn({ error, peerId }, "[PROFILE] Failed to resolve peer presence by peer ID");
    return null;
  }

  return normalizePeerPresenceRow(data as PeerPresenceRpcRow | PeerPresenceRpcRow[] | null);
}

/**
 * Clear presence only when the provided session matches current presence ownership.
 */
export async function clearOwnPresenceIfSessionMatches(sessionId: string): Promise<boolean> {
  if (!sessionId) {
    return false;
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("clear_presence_if_session", {
      p_session_id: sessionId,
    })
  );

  if (error) {
    logger.warn({ error, sessionId }, "[PROFILE] Failed to clear presence for session");
    return false;
  }

  return Boolean(data);
}

/**
 * Create a profile for a user (usually called automatically by trigger)
 */
export async function createUserProfile(
  userId: string,
  displayName?: string
): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from("user_profiles")
    .insert({
      user_id: userId,
      display_name: displayName,
      avatar_icon: "person",
      avatar_color: "bg-primary",
    })
    .select()
    .single();

  if (error) {
    logger.error({ error }, "Error creating user profile");
    return null;
  }

  return data;
}
