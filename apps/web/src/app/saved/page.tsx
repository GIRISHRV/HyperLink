"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import AppHeader from "@/components/app-header";
import EmptyState from "@/components/empty-state";
import { Ripple } from "@/components/ripple";
import { HeroSkeleton, ListSkeleton, PageHeaderSkeleton } from "@/components/skeletons";
import { Button } from "@/components/ui/button";
import { useRequireAuth } from "@/lib/hooks/use-require-auth";
import {
  isPeerPresenceFresh,
  resolvePeerPresencesByUserIds,
  type PeerPresenceMode,
} from "@/lib/services/profile-service";
import {
  clearSavedPeersRemote,
  getSavedPeersRemote,
  getUserDisplayNamesByIds,
  removeSavedPeerRemote,
  savePeerRemoteByUser,
  type SavedPeerRemoteRow,
} from "@/lib/services/saved-peers-service";
import { createReceiveRequest } from "@/lib/services/receive-requests-service";
import { supabase } from "@/lib/supabase/client";
import {
  clearSavedPeers,
  getSavedPeers,
  removeSavedPeerByUser,
  type SavedPeer,
} from "@/lib/utils/saved-peers";
import { logger } from "@repo/utils";
import { toast } from "sonner";

type PeerDiscoveryRow = {
  user_id: string;
  active_peer_id: string | null;
  presence_mode: PeerPresenceMode;
  presence_updated_at: string | null;
  presence_session_id: string | null;
};

type SavedPeerEntry = {
  userId: string;
  displayName: string | null;
  lastKnownPeerId: string | null;
  lastKnownMode: string | null;
  savedAt: string;
  updatedAt: string;
};

function toEntryFromLocal(peer: SavedPeer): SavedPeerEntry {
  return {
    userId: peer.userId,
    displayName: null,
    lastKnownPeerId: peer.lastKnownPeerId,
    lastKnownMode: peer.lastKnownMode,
    savedAt: peer.savedAt,
    updatedAt: peer.savedAt,
  };
}

function toEntryFromRemote(peer: SavedPeerRemoteRow): SavedPeerEntry {
  return {
    userId: peer.peer_user_id,
    displayName: (peer.peer_display_name || "").trim() || null,
    lastKnownPeerId: peer.last_known_peer_id,
    lastKnownMode: peer.last_known_mode,
    savedAt: peer.saved_at,
    updatedAt: peer.updated_at,
  };
}

function toTimestamp(value: string | null | undefined) {
  if (!value) {
    return 0;
  }
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function mergeSavedPeerEntries(localEntries: SavedPeerEntry[], remoteEntries: SavedPeerEntry[]) {
  const merged = new Map<string, SavedPeerEntry>();

  const upsert = (entry: SavedPeerEntry) => {
    const existing = merged.get(entry.userId);
    if (!existing) {
      merged.set(entry.userId, entry);
      return;
    }

    const existingUpdatedAt = toTimestamp(existing.updatedAt);
    const entryUpdatedAt = toTimestamp(entry.updatedAt);

    if (entryUpdatedAt >= existingUpdatedAt) {
      merged.set(entry.userId, {
        ...existing,
        ...entry,
        displayName: entry.displayName || existing.displayName,
      });
      return;
    }

    // Keep richer identity labels even when the row is older.
    if (!existing.displayName && entry.displayName) {
      merged.set(entry.userId, {
        ...existing,
        displayName: entry.displayName,
      });
    }
  };

  localEntries.forEach(upsert);
  remoteEntries.forEach(upsert);

  return Array.from(merged.values()).sort(
    (a, b) => toTimestamp(b.updatedAt) - toTimestamp(a.updatedAt)
  );
}

function formatSavedDate(value: string) {
  return new Date(value).toLocaleString("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatUserIdLabel(userId: string) {
  if (userId.length <= 12) {
    return userId;
  }
  return `${userId.slice(0, 8)}...${userId.slice(-4)}`;
}

function isUuidLike(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export default function SavedPeersPage() {
  const router = useRouter();
  const t = useTranslations("saved");
  const { user, loading: authLoading } = useRequireAuth();

  const ICON_SEARCH = "search";
  const ICON_REFRESH = "refresh";
  const ICON_NOTIFICATIONS_ACTIVE = "notifications_active";
  const ICON_DELETE_SWEEP = "delete_sweep";
  const ICON_NORTH_EAST = "north_east";
  const ICON_DELETE = "delete";

  const [savedPeers, setSavedPeers] = useState<SavedPeerEntry[]>([]);
  const [presenceByUserId, setPresenceByUserId] = useState<Record<string, PeerDiscoveryRow>>({});
  const [pendingRequestByUserId, setPendingRequestByUserId] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingPeers, setLoadingPeers] = useState(true);
  const [refreshingPresence, setRefreshingPresence] = useState(false);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);

  const loadSavedPeers = useCallback(async () => {
    const selfUserId = user?.id || "";

    const localEntries = getSavedPeers()
      .map(toEntryFromLocal)
      .filter((entry) => entry.userId && entry.userId !== selfUserId);

    const remoteRows = await getSavedPeersRemote();
    let remoteEntries = (remoteRows || [])
      .map(toEntryFromRemote)
      .filter((entry) => entry.userId && entry.userId !== selfUserId);

    // Backfill local-only peers when remote fetch succeeds.
    if (remoteRows !== null) {
      const remoteUserIds = new Set(remoteEntries.map((entry) => entry.userId));
      const localOnlyEntries = localEntries
        .filter((entry) => !remoteUserIds.has(entry.userId))
        .map((entry) => ({
          userId: entry.userId,
          lastKnownPeerId: entry.lastKnownPeerId,
          lastKnownMode: entry.lastKnownMode,
        }));

      if (localOnlyEntries.length > 0) {
        await Promise.all(
          localOnlyEntries.map((entry) =>
            savePeerRemoteByUser(entry.userId, {
              lastKnownPeerId: entry.lastKnownPeerId,
              lastKnownMode: entry.lastKnownMode,
            })
          )
        );

        const reloadedRemoteRows = await getSavedPeersRemote();
        if (reloadedRemoteRows) {
          remoteEntries = reloadedRemoteRows
            .map(toEntryFromRemote)
            .filter((entry) => entry.userId && entry.userId !== selfUserId);
        }
      }
    }

    const merged = mergeSavedPeerEntries(localEntries, remoteEntries);

    const missingNameUserIds = merged
      .filter((entry) => !entry.displayName && isUuidLike(entry.userId))
      .map((entry) => entry.userId);

    if (missingNameUserIds.length > 0) {
      const displayNameByUserId = await getUserDisplayNamesByIds(missingNameUserIds);
      const enriched = merged.map((entry) => ({
        ...entry,
        displayName:
          entry.displayName ||
          (Reflect.get(displayNameByUserId, entry.userId) as string | undefined) ||
          null,
      }));
      setSavedPeers(enriched);
      return enriched;
    }

    setSavedPeers(merged);
    return merged;
  }, [user?.id]);

  const refreshPresence = useCallback(async (userIds: string[]) => {
    if (userIds.length === 0) {
      setPresenceByUserId({});
      return;
    }

    setRefreshingPresence(true);

    try {
      const resolvedByUserId = await resolvePeerPresencesByUserIds(userIds);
      const nextPresenceByUserId: Record<string, PeerDiscoveryRow> = {};

      userIds.forEach((userId) => {
        const row = Reflect.get(resolvedByUserId, userId) as PeerDiscoveryRow | undefined;
        if (!row) {
          return;
        }

        Reflect.set(nextPresenceByUserId, userId, {
          user_id: row.user_id,
          active_peer_id: row.active_peer_id,
          presence_mode: row.presence_mode,
          presence_updated_at: row.presence_updated_at,
          presence_session_id: row.presence_session_id,
        });
      });

      setPresenceByUserId(nextPresenceByUserId);
    } catch (error) {
      logger.warn({ error }, "[SAVED] Failed to refresh peer presence");
    } finally {
      setRefreshingPresence(false);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setLoadingPeers(true);
    const merged = await loadSavedPeers();
    await refreshPresence(Array.from(new Set(merged.map((entry) => entry.userId))));
    setLoadingPeers(false);
    toast.success("Saved peers refreshed.");
  }, [loadSavedPeers, refreshPresence]);

  useEffect(() => {
    if (authLoading) {
      return;
    }

    let isCancelled = false;
    setLoadingPeers(true);

    loadSavedPeers()
      .catch((error) => {
        logger.warn({ error }, "[SAVED] Failed to load saved peers");
      })
      .finally(() => {
        if (!isCancelled) {
          setLoadingPeers(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [authLoading, loadSavedPeers]);

  const trackedUserIds = useMemo(() => {
    return Array.from(new Set(savedPeers.map((entry) => entry.userId))).filter(Boolean);
  }, [savedPeers]);

  useEffect(() => {
    void refreshPresence(trackedUserIds);

    if (trackedUserIds.length === 0) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void refreshPresence(trackedUserIds);
    }, 12_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [refreshPresence, trackedUserIds]);

  const visiblePeers = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return savedPeers;
    }

    return savedPeers.filter((entry) => {
      const normalizedName = (entry.displayName || "").toLowerCase();
      return (
        entry.userId.toLowerCase().includes(normalizedQuery) ||
        normalizedName.includes(normalizedQuery)
      );
    });
  }, [savedPeers, searchQuery]);

  const onlinePeersCount = useMemo(() => {
    return savedPeers.filter((entry) => {
      const presence = Reflect.get(presenceByUserId, entry.userId) as PeerDiscoveryRow | undefined;
      if (!presence) {
        return false;
      }

      return isPeerPresenceFresh({ presence_updated_at: presence.presence_updated_at });
    }).length;
  }, [presenceByUserId, savedPeers]);

  const getPresenceMeta = useCallback(
    (entry: SavedPeerEntry) => {
      const presence = Reflect.get(presenceByUserId, entry.userId) as PeerDiscoveryRow | undefined;
      const isFresh = Boolean(
        presence && isPeerPresenceFresh({ presence_updated_at: presence.presence_updated_at })
      );

      if (!isFresh || !presence) {
        return {
          canSend: false,
          statusLabel: "Offline",
          statusClass: "bg-white/10 text-gray-300 border border-white/20",
        };
      }

      if (presence.presence_mode === "receive" && presence.active_peer_id) {
        return {
          canSend: true,
          statusLabel: "Ready",
          statusClass: "bg-green-500/20 text-green-300 border border-green-500/40",
        };
      }

      if (presence.presence_mode === "busy") {
        return {
          canSend: false,
          statusLabel: "Busy",
          statusClass: "bg-amber-500/20 text-amber-300 border border-amber-500/40",
        };
      }

      return {
        canSend: false,
        statusLabel: "Online",
        statusClass: "bg-blue-500/20 text-blue-300 border border-blue-500/40",
      };
    },
    [presenceByUserId]
  );

  const handleSendSomething = useCallback(
    (entry: SavedPeerEntry) => {
      const presenceMeta = getPresenceMeta(entry);
      if (!presenceMeta.canSend) {
        toast.error("Peer is currently offline.");
        return;
      }

      const encodedUserId = encodeURIComponent(entry.userId);
      router.push(`/send?userId=${encodedUserId}&source=saved`);
    },
    [getPresenceMeta, router]
  );

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    const channel = supabase
      .channel(`saved-request-response-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "receive_requests",
          filter: `requester_user_id=eq.${user.id}`,
        },
        (payload) => {
          const updated = payload.new as {
            target_user_id?: string;
            status?: string;
          };

          const targetUserId = (updated.target_user_id || "").trim();
          const status = (updated.status || "").trim();
          if (!targetUserId || !status) {
            return;
          }

          setPendingRequestByUserId((prev) => {
            const next = { ...prev };
            Reflect.deleteProperty(next, targetUserId);
            return next;
          });

          if (status === "accepted") {
            toast.success("Peer accepted your request and opened Receive mode.");
            void handleRefresh();
            router.push(`/send?userId=${encodeURIComponent(targetUserId)}&source=saved`);
          } else if (status === "rejected") {
            toast.warning("Peer declined your receive request.");
          } else if (status === "expired") {
            toast.warning("Receive request expired.");
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [handleRefresh, router, user?.id]);

  const handleRequestReceive = useCallback(
    async (entry: SavedPeerEntry) => {
      const targetUserId = entry.userId;
      if (!targetUserId) {
        return;
      }

      if (!isUuidLike(targetUserId)) {
        toast.error("This saved peer is missing a valid account ID.");
        return;
      }

      if (user?.id && targetUserId === user.id) {
        toast.error("You cannot send a receive request to yourself.");
        return;
      }

      if (Reflect.get(pendingRequestByUserId, targetUserId)) {
        toast.info("Request already sent. Waiting for response.");
        return;
      }

      setPendingRequestByUserId((prev) => {
        const next = { ...prev };
        Reflect.set(next, targetUserId, true);
        return next;
      });

      const result = await createReceiveRequest(
        targetUserId,
        "Open Receive so I can send you a file."
      );
      if (!result) {
        setPendingRequestByUserId((prev) => {
          const next = { ...prev };
          Reflect.deleteProperty(next, targetUserId);
          return next;
        });
        toast.error("Could not send receive request.");
        return;
      }

      const label = entry.displayName || formatUserIdLabel(targetUserId);
      toast.success(`Request sent to ${label}.`);
    },
    [pendingRequestByUserId, user?.id]
  );

  const handleRemovePeer = useCallback(async (entry: SavedPeerEntry) => {
    removeSavedPeerByUser(entry.userId);
    setSavedPeers((prev) => prev.filter((item) => item.userId !== entry.userId));
    setPresenceByUserId((prev) => {
      const next = { ...prev };
      Reflect.deleteProperty(next, entry.userId);
      return next;
    });
    setPendingRequestByUserId((prev) => {
      const next = { ...prev };
      Reflect.deleteProperty(next, entry.userId);
      return next;
    });

    const deletedRemote = await removeSavedPeerRemote(entry.userId);
    if (!deletedRemote) {
      toast.warning("Peer removed locally, remote sync will retry later.");
    }
  }, []);

  const handleClearAll = useCallback(async () => {
    clearSavedPeers();
    setSavedPeers([]);
    setPresenceByUserId({});
    setPendingRequestByUserId({});
    setShowClearAllConfirm(false);

    const clearedRemote = await clearSavedPeersRemote();
    if (!clearedRemote) {
      toast.warning("Saved peers cleared locally, remote sync will retry later.");
    }
  }, []);

  if (authLoading || loadingPeers) {
    return (
      <div className="min-h-screen flex flex-col font-display bg-transparent text-white relative overflow-x-hidden animate-reveal">
        <AppHeader variant="app" />
        <main className="flex-grow w-full max-w-7xl mx-auto px-6 py-10">
          <div className="mb-8">
            <PageHeaderSkeleton />
          </div>
          <HeroSkeleton className="mb-8" />
          <ListSkeleton />
        </main>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col font-display bg-transparent text-white relative overflow-x-hidden animate-reveal"
      data-testid="saved-page"
    >
      <AppHeader variant="app" />

      <main className="flex-grow w-full max-w-7xl mx-auto px-6 py-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <h2 className="text-4xl md:text-5xl font-black uppercase tracking-[-0.05em] leading-tight mb-2 text-white">
              {t("title")}
            </h2>
            <p className="text-gray-400 max-w-xl">{t("subtitle")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void handleRefresh()}>
              <span className="material-symbols-outlined text-sm">{ICON_REFRESH}</span>
              {t("refresh")}
            </Button>
            <Button size="sm" asChild>
              <Link href="/send">
                <span>{t("startNew")}</span>
              </Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="rounded-xl bg-surface-elevated border border-white/10 p-5">
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-widest mb-2">
              {t("title")}
            </p>
            <p className="text-4xl font-black text-white tracking-tight">{savedPeers.length}</p>
          </div>
          <div className="rounded-xl bg-surface-elevated border border-white/10 p-5">
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-widest mb-2">
              {t("onlineNow")}
            </p>
            <p className="text-4xl font-black text-white tracking-tight">{onlinePeersCount}</p>
            <p className="text-xs text-gray-400 mt-2">
              {refreshingPresence ? t("refreshingLiveStatus") : t("presenceUpdates")}
            </p>
          </div>
        </div>

        <div className="mb-6 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <label className="relative block w-full md:max-w-md">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-sm text-gray-500">
              {ICON_SEARCH}
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label="Search saved peers"
              className="w-full h-10 pl-10 pr-3 bg-black/20 border border-white/15 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
            />
          </label>

          {savedPeers.length > 0 && (
            <div className="w-full md:w-auto flex md:justify-end">
              {showClearAllConfirm ? (
                <div className="w-full md:w-auto flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="text-xs text-gray-400 md:whitespace-nowrap">
                    {t("clearAllConfirm")}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleClearAll()}
                      className="px-3 py-1.5 text-xs font-bold uppercase bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/40 transition-all active:scale-95 rounded-none relative overflow-hidden"
                    >
                      <span className="relative z-10">{t("confirm")}</span>
                      <Ripple color="rgba(239, 68, 68, 0.3)" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowClearAllConfirm(false)}
                      className="px-3 py-1.5 text-xs font-bold uppercase text-gray-400 border border-white/10 hover:border-white/30 transition-all active:scale-95 rounded-none relative overflow-hidden"
                    >
                      <span className="relative z-10">{t("cancel")}</span>
                      <Ripple />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowClearAllConfirm(true)}
                  className="w-full md:w-auto px-4 py-2 uppercase text-xs font-bold border border-red-500/30 text-red-400 hover:bg-red-500/20 transition-all active:scale-95 flex items-center justify-center gap-1.5 rounded-none relative overflow-hidden"
                >
                  <span className="material-symbols-outlined text-sm relative z-10">
                    {ICON_DELETE_SWEEP}
                  </span>
                  <span className="relative z-10">{t("clearAll")}</span>
                  <Ripple color="rgba(239, 68, 68, 0.3)" />
                </button>
              )}
            </div>
          )}
        </div>

        {visiblePeers.length === 0 ? (
          <EmptyState
            title={savedPeers.length === 0 ? t("noPeersYet") : t("noMatches")}
            description={savedPeers.length === 0 ? t("noPeersYetDesc") : t("noMatchesDesc")}
            actionLabel={t("openReceive")}
            actionLink="/receive"
            icon="bookmark"
          />
        ) : (
          <div className="bg-surface-elevated rounded-xl overflow-hidden border border-white/10">
            <div className="hidden md:grid grid-cols-12 gap-4 px-6 py-3 bg-black/20 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-white/5">
              <div className="col-span-5">{t("peer")}</div>
              <div className="col-span-2">{t("status")}</div>
              <div className="hidden md:block md:col-span-3">{t("savedAt")}</div>
              <div className="col-span-5 md:col-span-2 text-right">{t("actions")}</div>
            </div>

            {visiblePeers.map((entry, index) => {
              const presenceMeta = getPresenceMeta(entry);
              const colorStrip =
                index % 3 === 0
                  ? "bg-primary"
                  : index % 3 === 1
                    ? "bg-bauhaus-blue"
                    : "bg-bauhaus-red";

              return (
                <div
                  key={entry.userId}
                  className="group grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 px-4 md:px-6 py-4 items-start md:items-center hover:bg-white/5 transition-colors border-b border-white/5 relative"
                  data-testid="saved-peer-row"
                >
                  <div className={`absolute left-0 top-0 bottom-0 w-1 ${colorStrip}`}></div>

                  <div className="md:col-span-5 min-w-0 pr-4 md:pr-0">
                    <p className="text-sm font-bold text-white truncate">
                      {entry.displayName || formatUserIdLabel(entry.userId)}
                    </p>
                    <p className="text-xs font-mono text-gray-500 truncate">{entry.userId}</p>
                    {entry.lastKnownPeerId && (
                      <p className="text-[11px] text-gray-500 mt-1 truncate">
                        {t("lastPeerRoute")} {entry.lastKnownPeerId}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-2 flex items-center justify-between md:justify-start gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-black uppercase tracking-wider ${presenceMeta.statusClass}`}
                    >
                      {presenceMeta.statusLabel}
                    </span>
                    <span className="text-xs text-gray-400 md:hidden">
                      {formatSavedDate(entry.savedAt)}
                    </span>
                  </div>

                  <div className="hidden md:block md:col-span-3">
                    <span className="text-xs text-gray-400">{formatSavedDate(entry.savedAt)}</span>
                  </div>

                  <div className="md:col-span-2 w-full md:w-auto">
                    <div className="flex flex-wrap md:flex-nowrap items-center justify-start md:justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleSendSomething(entry)}
                        disabled={!presenceMeta.canSend}
                        className={`h-9 px-3 border text-[10px] sm:text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 transition-colors whitespace-nowrap ${
                          presenceMeta.canSend
                            ? "border-primary/40 text-primary hover:border-primary hover:text-white hover:bg-primary/20"
                            : "border-white/15 text-gray-500 cursor-not-allowed"
                        }`}
                      >
                        <span className="material-symbols-outlined text-sm">{ICON_NORTH_EAST}</span>
                        {t("sendSomething")}
                      </button>

                      {!presenceMeta.canSend && (
                        <button
                          type="button"
                          onClick={() => void handleRequestReceive(entry)}
                          disabled={Boolean(Reflect.get(pendingRequestByUserId, entry.userId))}
                          className={`h-9 px-3 border text-[10px] sm:text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 transition-colors whitespace-nowrap ${
                            Reflect.get(pendingRequestByUserId, entry.userId)
                              ? "border-white/15 text-gray-500 cursor-not-allowed"
                              : "border-bauhaus-blue/40 text-bauhaus-blue hover:border-bauhaus-blue hover:text-white hover:bg-bauhaus-blue/20"
                          }`}
                        >
                          <span className="material-symbols-outlined text-sm">
                            {ICON_NOTIFICATIONS_ACTIVE}
                          </span>
                          {Reflect.get(pendingRequestByUserId, entry.userId)
                            ? t("requested")
                            : t("requestReceive")}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleRemovePeer(entry)}
                        className="inline-flex h-9 w-9 items-center justify-center border border-white/15 text-gray-300 hover:border-red-500/60 hover:text-red-300 transition-colors shrink-0"
                        aria-label={`Remove saved peer ${entry.userId}`}
                      >
                        <span className="material-symbols-outlined text-[16px]">{ICON_DELETE}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
