import { supabase } from "@/lib/supabase/client";
import { withRetry } from "@/lib/utils/with-retry";
import { logger } from "@repo/utils";

export interface SavedPeerRemoteRow {
  peer_user_id: string;
  peer_display_name?: string | null;
  last_known_peer_id: string | null;
  last_known_mode: string | null;
  saved_at: string;
  updated_at: string;
}

interface UserDisplayNameRow {
  user_id: string;
  display_name: string | null;
}

function normalizeMode(mode?: string | null) {
  const trimmed = mode?.trim();
  return trimmed ? trimmed : null;
}

function normalizePeerId(peerId?: string | null) {
  const trimmed = peerId?.trim();
  return trimmed ? trimmed : null;
}

export async function savePeerRemoteByUser(
  peerUserId: string,
  options?: {
    lastKnownPeerId?: string | null;
    lastKnownMode?: string | null;
  }
): Promise<boolean> {
  const normalizedPeerUserId = peerUserId.trim();
  if (!normalizedPeerUserId) {
    return false;
  }

  const { error } = await withRetry(() =>
    supabase.rpc("upsert_saved_peer", {
      p_peer_user_id: normalizedPeerUserId,
      p_last_known_peer_id: normalizePeerId(options?.lastKnownPeerId),
      p_last_known_mode: normalizeMode(options?.lastKnownMode),
    })
  );

  if (error) {
    logger.debug({ error, peerUserId: normalizedPeerUserId }, "[SAVED] Remote save failed");
    return false;
  }

  return true;
}

export async function getSavedPeersRemote(): Promise<SavedPeerRemoteRow[] | null> {
  const { data, error } = await withRetry(() => supabase.rpc("get_saved_peers"));

  if (error) {
    logger.debug({ error }, "[SAVED] Failed to load remote saved peers");
    return null;
  }

  if (!Array.isArray(data)) {
    return [];
  }

  return data
    .filter((item): item is Record<string, unknown> => {
      return typeof item === "object" && item !== null;
    })
    .map((item) => {
      const peerUserId = String(item.peer_user_id || "").trim();
      const savedAt = typeof item.saved_at === "string" ? item.saved_at : "";
      const updatedAt =
        typeof item.updated_at === "string" && item.updated_at ? item.updated_at : savedAt;

      return {
        peer_user_id: peerUserId,
        peer_display_name:
          typeof item.peer_display_name === "string" ? item.peer_display_name : null,
        last_known_peer_id:
          typeof item.last_known_peer_id === "string" ? item.last_known_peer_id : null,
        last_known_mode: typeof item.last_known_mode === "string" ? item.last_known_mode : null,
        saved_at: savedAt,
        updated_at: updatedAt,
      } satisfies SavedPeerRemoteRow;
    })
    .filter((item) => Boolean(item.peer_user_id && item.saved_at));
}

export async function getUserDisplayNamesByIds(userIds: string[]): Promise<Record<string, string>> {
  const normalizedUserIds = Array.from(
    new Set(userIds.map((value) => value.trim()).filter(Boolean))
  );

  if (normalizedUserIds.length === 0) {
    return {};
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("get_user_display_names", {
      p_user_ids: normalizedUserIds,
    })
  );

  if (error) {
    logger.debug({ error }, "[SAVED] Failed to fetch display names by IDs");
    return {};
  }

  if (!Array.isArray(data)) {
    return {};
  }

  const rows = data.filter((row): row is UserDisplayNameRow => {
    return (
      typeof row === "object" &&
      row !== null &&
      typeof (row as UserDisplayNameRow).user_id === "string" &&
      (((row as UserDisplayNameRow).display_name ?? null) === null ||
        typeof (row as UserDisplayNameRow).display_name === "string")
    );
  });

  const nextMap: Record<string, string> = {};
  rows.forEach((row) => {
    const normalizedName = (row.display_name || "").trim();
    if (normalizedName) {
      Object.assign(nextMap, { [row.user_id]: normalizedName });
    }
  });

  return nextMap;
}

export async function removeSavedPeerRemote(peerUserId: string): Promise<boolean> {
  const normalizedPeerUserId = peerUserId.trim();
  if (!normalizedPeerUserId) {
    return false;
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("delete_saved_peer", {
      p_peer_user_id: normalizedPeerUserId,
    })
  );

  if (error) {
    logger.debug({ error, peerUserId: normalizedPeerUserId }, "[SAVED] Remote delete failed");
    return false;
  }

  return Boolean(data);
}

export async function clearSavedPeersRemote(): Promise<boolean> {
  const { error } = await withRetry(() => supabase.rpc("clear_saved_peers"));

  if (error) {
    logger.debug({ error }, "[SAVED] Failed to clear remote saved peers");
    return false;
  }

  return true;
}
