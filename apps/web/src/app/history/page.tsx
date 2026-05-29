"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUserTransfersRealtime } from "@/lib/hooks/use-transfer-realtime";
import { useRequireAuth } from "@/lib/hooks/use-require-auth";
import { resolvePeerPresencesByUserIds } from "@/lib/services/profile-service";
import { formatFileSize, STATUS_CONFIG, logger } from "@repo/utils";
import TransferDetailsModal from "@/components/transfer-details-modal";
import { DataMovedCard } from "@/components/stats/data-moved-card";
import EmptyState from "@/components/empty-state";
import { Ripple } from "@/components/ripple";
import type { Transfer } from "@repo/types";
import AppHeader from "@/components/app-header";
import {
  HeroSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  TableRowSkeleton,
} from "@/components/skeletons";
import { useTranslations } from "next-intl";

type DateFilter = "all" | "today" | "7d" | "30d";

function getSafeStatusStyle(status: string) {
  if (status === "complete") return STATUS_CONFIG.complete;
  if (status === "transferring") return STATUS_CONFIG.transferring;
  if (status === "connecting") return STATUS_CONFIG.connecting;
  if (status === "failed") return STATUS_CONFIG.failed;
  if (status === "paused") return STATUS_CONFIG.paused;
  return STATUS_CONFIG.pending;
}

function getPeerColor(index: number) {
  const peerColors = [
    { bg: "bg-blue-900/50", text: "text-blue-200" },
    { bg: "bg-yellow-900/50", text: "text-yellow-200" },
    { bg: "bg-red-900/50", text: "text-red-200" },
    { bg: "bg-green-900/50", text: "text-green-200" },
    { bg: "bg-purple-900/50", text: "text-purple-200" },
  ];
  const item = peerColors.at(index % peerColors.length);
  return item || { bg: "bg-blue-900/50", text: "text-blue-200" };
}

export default function HistoryPage() {
  const router = useRouter();
  const t = useTranslations("history");
  const [filter, setFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [showClearAll, setShowClearAll] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<Transfer | null>(null);
  const [relatedPeerIds, setRelatedPeerIds] = useState<Map<string, string>>(new Map());

  const {
    transfers,
    loading: transfersLoading,
    removeMultipleTransfers,
    refresh,
    loadMore,
    hasMore,
  } = useUserTransfersRealtime(20);

  const { user, loading } = useRequireAuth();

  useEffect(() => {
    const userId = user?.id;

    if (!userId || transfers.length === 0) {
      setRelatedPeerIds(new Map());
      return;
    }

    const relatedUserIds = Array.from(
      new Set(
        transfers
          .map((transfer) =>
            transfer.sender_id === userId ? transfer.receiver_id : transfer.sender_id
          )
          .filter((id): id is string => Boolean(id))
      )
    );

    if (relatedUserIds.length === 0) {
      setRelatedPeerIds(new Map());
      return;
    }

    let isCancelled = false;

    async function fetchPeerMappings() {
      const presenceByUserId = await resolvePeerPresencesByUserIds(relatedUserIds);

      if (isCancelled) {
        return;
      }

      const nextMappings = new Map<string, string>();
      Object.entries(presenceByUserId).forEach(([relatedUserId, presence]) => {
        if (presence.active_peer_id) {
          nextMappings.set(relatedUserId, presence.active_peer_id);
        }
      });

      setRelatedPeerIds(nextMappings);
    }

    fetchPeerMappings().catch((error) => {
      logger.warn({ error }, "[HISTORY] Unexpected peer mapping error");
      if (!isCancelled) {
        setRelatedPeerIds(new Map());
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [transfers, user?.id]);

  useEffect(() => {
    // App Badging API - Clear badge when entering history
    if ("clearAppBadge" in navigator) {
      navigator
        .clearAppBadge()
        .catch((e: unknown) => logger.error({ e }, "[HISTORY] clearAppBadge failed:"));
    }
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen p-6 md:p-8 lg:p-12 animate-reveal relative overflow-hidden flex flex-col">
        <div className="relative z-10 w-full max-w-7xl mx-auto flex flex-col h-full">
          <div className="mb-8">
            <PageHeaderSkeleton />
          </div>
          <main className="flex-grow w-full">
            <HeroSkeleton className="mb-10" />
            <ListSkeleton />
          </main>
        </div>
      </div>
    );
  }

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const isWithinDateFilter = (createdAt: string) => {
    if (dateFilter === "all") {
      return true;
    }

    const createdAtTime = new Date(createdAt).getTime();
    const now = Date.now();

    if (dateFilter === "today") {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      return createdAtTime >= startOfDay.getTime();
    }

    if (dateFilter === "7d") {
      return createdAtTime >= now - 7 * 24 * 60 * 60 * 1000;
    }

    return createdAtTime >= now - 30 * 24 * 60 * 60 * 1000;
  };

  const getRelatedPeerId = (transfer: Transfer) => {
    const relatedUserId =
      transfer.sender_id === user?.id ? transfer.receiver_id : transfer.sender_id;

    if (!relatedUserId) {
      return null;
    }

    return relatedPeerIds.get(relatedUserId) || null;
  };

  const handleContinueWithPeer = (transfer: Transfer) => {
    const relatedUserId =
      transfer.sender_id === user?.id ? transfer.receiver_id : transfer.sender_id;

    if (!relatedUserId) {
      return;
    }

    const encodedUserId = encodeURIComponent(relatedUserId);
    const sourceTransferId = encodeURIComponent(transfer.id);
    router.push(`/send?userId=${encodedUserId}&sourceTransferId=${sourceTransferId}`);
  };

  const handleRetryTransfer = (transfer: Transfer) => {
    const isSentByCurrentUser = transfer.sender_id === user?.id;

    if (isSentByCurrentUser) {
      const receiverUserId = transfer.receiver_id;
      if (!receiverUserId) {
        return;
      }

      const encodedUserId = encodeURIComponent(receiverUserId);
      const sourceTransferId = encodeURIComponent(transfer.id);
      router.push(`/send?userId=${encodedUserId}&sourceTransferId=${sourceTransferId}&retry=1`);
      return;
    }

    const sourceTransferId = encodeURIComponent(transfer.id);
    router.push(`/receive?retryTransferId=${sourceTransferId}`);
  };

  const filteredTransfers = transfers.filter((t) => {
    if (filter === "all") return true;
    if (filter === "sent") return user && t.sender_id === user.id;
    if (filter === "received") return user && t.receiver_id === user.id;
    if (t.status !== filter) return false;

    return true;
  });

  const visibleTransfers = filteredTransfers.filter((transfer) => {
    if (normalizedSearchQuery && !transfer.filename.toLowerCase().includes(normalizedSearchQuery)) {
      return false;
    }

    return isWithinDateFilter(transfer.created_at);
  });

  const deletableTransfers = transfers.filter(
    (t) => t.status === "complete" || t.status === "failed" || t.status === "cancelled"
  );

  async function handleClearAll() {
    const ids = deletableTransfers.map((t) => t.id);
    if (ids.length === 0) {
      setShowClearAll(false);
      return;
    }
    try {
      await removeMultipleTransfers(ids);
    } catch (err) {
      logger.error({ err }, "[HISTORY] Clear all failed:");
    }
    setShowClearAll(false);
  }

  const getFileIcon = (filename: string) => {
    const ext = filename.split(".").pop()?.toLowerCase();
    switch (ext) {
      case "zip":
      case "rar":
      case "7z":
        return "folder_zip";
      case "pdf":
        return "picture_as_pdf";
      case "doc":
      case "docx":
      case "txt":
        return "description";
      case "xlsx":
      case "xls":
      case "csv":
        return "grid_on";
      case "mp4":
      case "avi":
      case "mkv":
      case "mov":
        return "movie";
      case "jpg":
      case "jpeg":
      case "png":
      case "gif":
        return "image";
      case "mp3":
      case "wav":
        return "audio_file";
      default:
        return "insert_drive_file";
    }
  };

  const getDirectionMeta = (transfer: Transfer) => {
    if (transfer.sender_id === user?.id) {
      return {
        label: t("direction.sent"),
        badgeClass:
          "inline-flex items-center gap-1.5 px-2 py-1 rounded bg-blue-900/30 text-blue-400 text-xs font-black uppercase tracking-wider border border-blue-500/30",
        icon: "upload",
      };
    }

    return {
      label: t("direction.received"),
      badgeClass:
        "inline-flex items-center gap-1.5 px-2 py-1 rounded bg-purple-900/30 text-purple-400 text-xs font-black uppercase tracking-wider border border-purple-500/30",
      icon: "download",
    };
  };

  const formatTransferDateTime = (value: string) =>
    new Date(value)
      .toLocaleString("en-US", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
      .replace(",", "");

  return (
    <div
      className="min-h-screen flex flex-col font-display bg-transparent text-white relative overflow-x-hidden animate-reveal"
      data-testid="history-page"
    >
      {/* Navigation */}
      <AppHeader variant="app" />

      {/* Main Content */}
      <main className="flex-grow w-full max-w-7xl mx-auto px-6 py-10" data-testid="history-main">
        {/* Stats Section */}
        <div className="mb-8">
          <DataMovedCard userId={user?.id || ""} />
        </div>

        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <h2 className="text-4xl md:text-5xl font-black uppercase tracking-[-0.05em] leading-tight mb-2 text-white">
              {t("title")}
            </h2>
            <p className="text-gray-400 max-w-lg font-normal">{t("subtitle")}</p>
          </div>

          {/* Filter Actions */}
          <div className="w-full md:w-auto flex flex-col gap-3">
            <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                onClick={() => setFilter("all")}
                className={`shrink-0 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all active:scale-95 relative overflow-hidden ${
                  filter === "all"
                    ? "bg-primary text-black"
                    : "bg-transparent border border-gray-700 text-gray-300 hover:border-primary hover:text-primary"
                }`}
              >
                <span className="relative z-10">{t("filters.all")}</span>
                <Ripple color={filter === "all" ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.2)"} />
              </button>

              <button
                onClick={() => setFilter("sent")}
                className={`shrink-0 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all active:scale-95 relative overflow-hidden ${
                  filter === "sent"
                    ? "bg-primary text-black"
                    : "bg-transparent border border-gray-700 text-gray-300 hover:border-primary hover:text-primary"
                }`}
              >
                <span className="relative z-10">{t("filters.sent")}</span>
                <Ripple color={filter === "sent" ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.2)"} />
              </button>

              <button
                onClick={() => setFilter("received")}
                className={`shrink-0 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all active:scale-95 relative overflow-hidden ${
                  filter === "received"
                    ? "bg-primary text-black"
                    : "bg-transparent border border-gray-700 text-gray-300 hover:border-primary hover:text-primary"
                }`}
              >
                <span className="relative z-10">{t("filters.received")}</span>
                <Ripple
                  color={filter === "received" ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.2)"}
                />
              </button>

              <button
                onClick={() => setFilter("complete")}
                className={`shrink-0 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all active:scale-95 relative overflow-hidden ${
                  filter === "complete"
                    ? "bg-primary text-black"
                    : "bg-transparent border border-gray-700 text-gray-300 hover:border-primary hover:text-primary"
                }`}
              >
                <span className="relative z-10">{t("filters.completed")}</span>
                <Ripple
                  color={filter === "complete" ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.2)"}
                />
              </button>

              <button
                onClick={() => setFilter("failed")}
                className={`shrink-0 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all active:scale-95 relative overflow-hidden ${
                  filter === "failed"
                    ? "bg-primary text-black"
                    : "bg-transparent border border-gray-700 text-gray-300 hover:border-primary hover:text-primary"
                }`}
              >
                <span className="relative z-10">{t("filters.failed")}</span>
                <Ripple color={filter === "failed" ? "rgba(0,0,0,0.2)" : "rgba(255,255,255,0.2)"} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[minmax(260px,1fr)_180px] gap-2 md:max-w-xl md:ml-auto">
              <label className="relative block">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-sm text-gray-500">
                  {"search"}
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={t("filters.searchPlaceholder")}
                  aria-label="Search transfer filename"
                  className="w-full h-10 pl-10 pr-3 bg-black/20 border border-white/15 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-primary"
                />
              </label>

              <select
                value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value as DateFilter)}
                aria-label="Filter transfers by date"
                className="h-10 px-3 bg-black/20 border border-white/15 text-sm text-white focus:outline-none focus:border-primary"
              >
                <option value="all">{t("filters.dateFilter.all")}</option>
                <option value="today">{t("filters.dateFilter.today")}</option>
                <option value="7d">{t("filters.dateFilter.7d")}</option>
                <option value="30d">{t("filters.dateFilter.30d")}</option>
              </select>
            </div>

            {/* Clear All Button */}
            {deletableTransfers.length > 0 && (
              <div className="w-full md:flex md:justify-end">
                {showClearAll ? (
                  <div className="w-full md:w-auto flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="text-xs text-gray-400 md:whitespace-nowrap">
                      {t("filters.clearConfirm", { count: deletableTransfers.length })}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleClearAll}
                        className="px-3 py-1.5 text-xs font-bold uppercase bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/40 transition-all active:scale-95 rounded-none relative overflow-hidden"
                      >
                        <span className="relative z-10">{t("filters.confirm")}</span>
                        <Ripple color="rgba(239, 68, 68, 0.3)" />
                      </button>
                      <button
                        onClick={() => setShowClearAll(false)}
                        className="px-3 py-1.5 text-xs font-bold uppercase text-gray-400 border border-white/10 hover:border-white/30 transition-all active:scale-95 rounded-none relative overflow-hidden"
                      >
                        <span className="relative z-10">{t("filters.cancel")}</span>
                        <Ripple />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowClearAll(true)}
                    className="w-full md:w-auto px-4 py-2 uppercase text-xs font-bold border border-red-500/30 text-red-400 hover:bg-red-500/20 transition-all active:scale-95 flex items-center justify-center gap-1.5 rounded-none relative overflow-hidden"
                  >
                    <span className="material-symbols-outlined text-sm relative z-10">
                      {"delete_sweep"}
                    </span>
                    <span className="relative z-10">{t("filters.clearAll")}</span>
                    <Ripple color="rgba(239, 68, 68, 0.3)" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile List */}
        <div className="md:hidden space-y-3">
          {transfersLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-4 animate-pulse"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="size-10 rounded-lg bg-white/10" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-2/3 rounded-full bg-white/10" />
                      <div className="h-3 w-1/3 rounded-full bg-white/5" />
                    </div>
                    <div className="h-6 w-20 rounded-full bg-white/10" />
                  </div>
                  <div className="h-3 w-1/2 rounded-full bg-white/5" />
                </div>
              ))}
            </div>
          ) : visibleTransfers.length === 0 ? (
            <div className="py-8">
              <EmptyState
                title={t("empty.notFound")}
                description={
                  filter === "all" && !normalizedSearchQuery && dateFilter === "all"
                    ? t("empty.notFoundDescEmpty")
                    : t("empty.notFoundDescFilter")
                }
                actionLabel={t("empty.button")}
                actionLink="/send"
                icon="youtube_searched_for"
              />
            </div>
          ) : (
            visibleTransfers.map((transfer) => {
              const style = getSafeStatusStyle(transfer.status);
              const direction = getDirectionMeta(transfer);
              const relatedPeerId = getRelatedPeerId(transfer);

              return (
                <article
                  key={transfer.id}
                  className="rounded-xl border border-white/10 bg-surface-elevated p-4 transition-colors hover:border-primary/40 hover:bg-white/[0.06]"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTransfer(transfer)}
                    className="w-full text-left"
                    aria-label={`View transfer details for ${transfer.filename}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="size-11 rounded-lg bg-white/10 flex items-center justify-center text-gray-200 shrink-0">
                        <span className="material-symbols-outlined not-italic leading-none text-[20px]">
                          {getFileIcon(transfer.filename)}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-white break-words [overflow-wrap:anywhere] leading-snug">
                          {transfer.filename}
                        </p>
                        <p className="text-xs text-gray-400 mt-1">
                          {formatFileSize(transfer.file_size)} • {direction.label}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded ${style.bg} ${style.text} text-[10px] font-black uppercase tracking-wider border ${style.border}`}
                      >
                        <span
                          className={`material-symbols-outlined not-italic leading-none text-[13px] ${transfer.status === "transferring" ? "animate-spin" : ""}`}
                        >
                          {style.icon}
                        </span>
                        {transfer.status}
                      </span>
                      <span className="text-[11px] font-mono text-gray-500 shrink-0">
                        {formatTransferDateTime(transfer.created_at)}
                      </span>
                    </div>
                  </button>

                  {relatedPeerId && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleContinueWithPeer(transfer)}
                        className="h-8 px-3 border border-primary/50 text-primary hover:bg-primary/20 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-sm">{"north_east"}</span>
                        {t("mobile.continueWithPeer")}
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block w-full overflow-x-auto border border-white/10 rounded-none bg-white/5 backdrop-blur-md shadow-2xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-white/5">
                <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest w-1/4">
                  {t("table.file")}
                </th>
                <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest w-[120px]">
                  {t("table.size")}
                </th>
                <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest w-[120px]">
                  {t("table.direction")}
                </th>
                <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest w-[180px]">
                  {t("table.peer")}
                </th>
                <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest w-[140px]">
                  {t("table.status")}
                </th>
                <th className="py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-widest text-right">
                  {t("table.date")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {transfersLoading ? (
                <>
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <TableRowSkeleton key={i} />
                  ))}
                </>
              ) : visibleTransfers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12">
                    <div className="flex justify-center">
                      <EmptyState
                        title={t("empty.notFound")}
                        description={
                          filter === "all" && !normalizedSearchQuery && dateFilter === "all"
                            ? t("empty.notFoundDescEmpty")
                            : t("empty.notFoundDescFilter")
                        }
                        actionLabel={t("empty.button")}
                        actionLink="/send"
                        icon="youtube_searched_for"
                      />
                    </div>
                  </td>
                </tr>
              ) : (
                visibleTransfers.map((transfer, index) => {
                  const peerLetter = transfer.id.charAt(0).toUpperCase();
                  const peerColor = getPeerColor(index);
                  const style = getSafeStatusStyle(transfer.status);
                  const direction = getDirectionMeta(transfer);
                  const relatedPeerId = getRelatedPeerId(transfer);

                  return (
                    <tr
                      key={transfer.id}
                      className="group border-l-[3px] border-l-transparent hover:border-l-primary hover:bg-surface-elevated transition-all duration-150 ease-out"
                    >
                      <td className="py-5 px-6">
                        <div className="flex items-center gap-3">
                          <div className="size-10 bg-white/10 backdrop-blur-sm flex items-center justify-center rounded-none text-gray-300 group-hover:text-primary group-hover:bg-white/10 backdrop-blur-sm transition-colors">
                            <span className="material-symbols-outlined not-italic leading-none text-[18px]">
                              {getFileIcon(transfer.filename)}
                            </span>
                          </div>
                          <span className="font-bold text-white group-hover:text-primary transition-colors truncate max-w-[300px]">
                            {transfer.filename}
                          </span>
                        </div>
                      </td>
                      <td className="py-5 px-6 font-mono text-sm text-gray-400">
                        {formatFileSize(transfer.file_size)}
                      </td>
                      <td className="py-5 px-6">
                        <span className={direction.badgeClass}>
                          <span className="material-symbols-outlined not-italic leading-none text-[14px]">
                            {direction.icon}
                          </span>
                          {direction.label}
                        </span>
                      </td>
                      <td className="py-5 px-6">
                        <div className="flex items-center gap-2">
                          <div
                            className={`size-6 ${peerColor.bg} rounded-full flex items-center justify-center text-xs font-bold ${peerColor.text}`}
                          >
                            {peerLetter}
                          </div>
                          <span className="text-sm font-medium text-gray-300">
                            {t("peerLabel", { id: transfer.id.slice(0, 3).toUpperCase() })}
                          </span>
                        </div>
                      </td>
                      <td className="py-5 px-6">
                        <div className="flex items-center gap-3">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded ${style.bg} ${style.text} text-xs font-black uppercase tracking-wider border ${style.border}`}
                          >
                            <span
                              className={`material-symbols-outlined not-italic leading-none text-[14px] ${transfer.status === "transferring" ? "animate-spin" : ""}`}
                            >
                              {style.icon}
                            </span>
                            {transfer.status}
                          </span>
                        </div>
                      </td>
                      <td className="py-5 px-6">
                        <div className="flex items-center justify-end gap-3">
                          <span className="font-mono text-sm text-gray-500 group-hover:text-white">
                            {formatTransferDateTime(transfer.created_at)}
                          </span>
                          {relatedPeerId && (
                            <button
                              type="button"
                              onClick={() => handleContinueWithPeer(transfer)}
                              aria-label={`Continue with peer for ${transfer.filename}`}
                              className="inline-flex h-8 w-8 items-center justify-center border border-primary/40 text-primary hover:border-primary hover:text-white hover:bg-primary/20 transition-colors"
                            >
                              <span className="material-symbols-outlined not-italic leading-none text-[16px]">
                                {"north_east"}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedTransfer(transfer)}
                            aria-label={`View transfer details for ${transfer.filename}`}
                            className="inline-flex h-8 w-8 items-center justify-center border border-white/15 text-gray-300 hover:border-primary hover:text-primary transition-colors"
                          >
                            <span className="material-symbols-outlined not-italic leading-none text-[16px]">
                              {"open_in_new"}
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {hasMore && !transfersLoading && visibleTransfers.length > 0 && filter === "all" && (
          <div className="mt-4 p-4 border border-white/10 flex justify-center bg-white/5 backdrop-blur-md">
            <button
              onClick={() => loadMore()}
              className="px-8 py-3 bg-surface border border-white/20 text-white text-xs font-bold uppercase tracking-wider hover:border-primary hover:text-primary transition-colors flex items-center gap-2 rounded-none active:scale-95 duration-200"
            >
              <span className="material-symbols-outlined not-italic leading-none text-[18px]">
                {"expand_more"}
              </span>
              {t("loadMore")}
              <Ripple />
            </button>
          </div>
        )}
      </main>

      {/* Transfer Details Modal */}
      {selectedTransfer && (
        <TransferDetailsModal
          transfer={selectedTransfer}
          isOpen={true}
          currentUserId={user?.id}
          relatedPeerId={getRelatedPeerId(selectedTransfer)}
          onClose={() => setSelectedTransfer(null)}
          onUpdate={() => refresh()}
          onRetryTransfer={(transfer) => {
            setSelectedTransfer(null);
            handleRetryTransfer(transfer);
          }}
          onContinueWithPeer={(transfer) => {
            setSelectedTransfer(null);
            handleContinueWithPeer(transfer);
          }}
        />
      )}
    </div>
  );
}
