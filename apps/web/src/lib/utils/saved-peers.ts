export interface SavedPeer {
  userId: string;
  lastKnownPeerId: string | null;
  lastKnownMode: string | null;
  savedAt: string;
}

const SAVED_PEERS_STORAGE_KEY = "hl_saved_peers";
const MAX_SAVED_PEERS = 25;

function canUseStorage() {
  return typeof window !== "undefined";
}

function normalizeUserId(userId: string) {
  return userId.trim();
}

export function getSavedPeers(): SavedPeer[] {
  if (!canUseStorage()) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(SAVED_PEERS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((item): item is SavedPeer => {
      return (
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedPeer).userId === "string" &&
        ((item as SavedPeer).lastKnownPeerId === null ||
          typeof (item as SavedPeer).lastKnownPeerId === "string") &&
        ((item as SavedPeer).lastKnownMode === null ||
          typeof (item as SavedPeer).lastKnownMode === "string") &&
        typeof (item as SavedPeer).savedAt === "string"
      );
    });
  } catch {
    return [];
  }
}

export function savePeerByUser(
  userId: string,
  options?: {
    lastKnownPeerId?: string | null;
    lastKnownMode?: string | null;
  }
): boolean {
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId || !canUseStorage()) {
    return false;
  }

  try {
    const existing = getSavedPeers().filter((item) => item.userId !== normalizedUserId);
    const next: SavedPeer[] = [
      {
        userId: normalizedUserId,
        lastKnownPeerId: options?.lastKnownPeerId?.trim() || null,
        lastKnownMode: options?.lastKnownMode?.trim() || null,
        savedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, MAX_SAVED_PEERS);

    window.localStorage.setItem(SAVED_PEERS_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function removeSavedPeerByUser(userId: string): boolean {
  const normalizedUserId = normalizeUserId(userId);
  if (!normalizedUserId || !canUseStorage()) {
    return false;
  }

  try {
    const next = getSavedPeers().filter((item) => item.userId !== normalizedUserId);
    window.localStorage.setItem(SAVED_PEERS_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedPeers(): boolean {
  if (!canUseStorage()) {
    return false;
  }

  try {
    window.localStorage.removeItem(SAVED_PEERS_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

// Backward compatible alias used by older call sites.
export const savePeer = savePeerByUser;
