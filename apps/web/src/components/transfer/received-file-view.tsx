"use client";

import { useMemo, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { formatFileSize } from "@repo/utils";
import { savePeerByUser } from "@/lib/utils/saved-peers";
import { savePeerRemoteByUser } from "@/lib/services/saved-peers-service";

interface ReceivedFileViewProps {
  receivedFile: { name: string; size: number; blob?: Blob };
  onDownload: () => void;
  onShare: () => void;
  showShareFallback: boolean;
  onTextShareFallback: () => void;
  onReset: () => void;
  senderUserId?: string | null;
  senderPeerId?: string | null;
  onSendBack?: () => void;
  cleanupProgress?: { cleared: number; total: number } | null;
  isWakeLockActive?: boolean;
}

export default function ReceivedFileView({
  receivedFile,
  onDownload,
  onShare,
  showShareFallback,
  onTextShareFallback,
  onReset,
  senderUserId,
  senderPeerId,
  onSendBack,
  cleanupProgress,
  isWakeLockActive,
}: ReceivedFileViewProps) {
  const t = useTranslations("common");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">("idle");
  const canUsePeerActions = Boolean(senderUserId?.trim());

  // Create blob URL with proper cleanup to prevent memory leaks
  const blobUrl = useMemo(() => {
    if (!receivedFile.blob) return null;
    return URL.createObjectURL(receivedFile.blob);
  }, [receivedFile.blob]);

  useEffect(() => {
    setSaveStatus("idle");
  }, [senderUserId]);

  // Cleanup blob URL on unmount or when blob changes
  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  function handleSavePeer() {
    if (!senderUserId?.trim()) {
      setSaveStatus("error");
      return;
    }

    const wasSaved = savePeerByUser(senderUserId, {
      lastKnownPeerId: senderPeerId || null,
      lastKnownMode: "receive",
    });
    setSaveStatus(wasSaved ? "saved" : "error");

    if (wasSaved) {
      void savePeerRemoteByUser(senderUserId, {
        lastKnownPeerId: senderPeerId || null,
        lastKnownMode: "receive",
      });
    }
  }

  return (
    <div className="bg-black/60 backdrop-blur-xl p-6 border border-primary/20 shadow-[0_0_50px_-20px_rgba(var(--primary-rgb),0.2)] flex flex-col gap-6 animate-in zoom-in-95 fade-in duration-500 rounded-sm relative overflow-hidden group w-full max-w-full">
      {/* Holographic Scanline */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_0%,rgba(255,255,255,0.03)_50%,transparent_100%)] h-[200%] w-full animate-[scan_4s_linear_infinite] pointer-events-none" />

      <div className="flex justify-between items-start z-10 min-w-0">
        <div className="flex items-center gap-4 min-w-0">
          <div className="bg-primary/10 p-3 rounded-full border border-primary/20">
            <span className="material-symbols-outlined text-primary text-2xl">{"verified"}</span>
          </div>
          <div className="min-w-0">
            <p className="font-bold text-lg text-white tracking-tight break-words [overflow-wrap:anywhere]">
              {receivedFile.name}
            </p>
            <div className="flex items-center gap-3 mt-1">
              <p className="text-xs text-primary/60 font-mono uppercase tracking-widest">
                {formatFileSize(receivedFile.size)} • Verified Complete
              </p>
              {isWakeLockActive && (
                <div className="flex items-center gap-1 text-[10px] text-amber-500 font-bold uppercase tracking-tighter bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 animate-pulse">
                  <span className="material-symbols-outlined !text-[12px]">{"coffee"}</span>
                  Stay-Awake Active
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Task #6: Cleanup Progress */}
      {cleanupProgress && cleanupProgress.cleared < cleanupProgress.total && (
        <div className="bg-surface-inset p-3 border border-white/5 flex flex-col gap-2 z-10 animate-in fade-in slide-in-from-top-2">
          <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-widest">
            <span className="text-primary flex items-center gap-1">
              <span className="material-symbols-outlined !text-[14px] animate-spin">
                {"refresh"}
              </span>
              Cleaning up temporary storage...
            </span>
            <span className="text-muted">
              {Math.round((cleanupProgress.cleared / cleanupProgress.total) * 100)}%
            </span>
          </div>
          <div className="h-1 bg-white/5 w-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${(cleanupProgress.cleared / cleanupProgress.total) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* File Preview Container */}
      {receivedFile.blob && (
        <div className="bg-black/40 p-1 rounded border border-white/5 flex justify-center relative shadow-inner z-10">
          <div className="absolute inset-0 bg-primary/5 blur-xl rounded-full opacity-20" />

          {/* Image Preview */}
          {/\.(jpg|jpeg|png|gif|webp)$/i.test(receivedFile.name) ? (
            <div className="relative w-full h-[320px]">
              <Image
                src={blobUrl || ""}
                alt="Preview"
                fill
                className="object-contain rounded-sm z-10 transition-transform duration-500 hover:scale-[1.02]"
                unoptimized
              />
            </div>
          ) : /* Video Preview */
          /\.(mp4|webm|ogg)$/i.test(receivedFile.name) ? (
            <video
              src={blobUrl || ""}
              controls
              className="max-h-80 w-full rounded-sm relative z-10"
            />
          ) : /* PDF Preview */
          /\.pdf$/i.test(receivedFile.name) ? (
            <button
              type="button"
              aria-label={`Open PDF document ${receivedFile.name}`}
              className="w-full h-80 bg-surface rounded-sm overflow-hidden relative group cursor-pointer border border-white/5 hover:border-primary/30 transition-colors"
              onClick={onDownload}
            >
              <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500 group-hover:text-primary transition-colors z-10">
                <span className="material-symbols-outlined text-7xl mb-4 group-hover:scale-110 transition-transform duration-300">
                  {"picture_as_pdf"}
                </span>
                <span className="text-sm font-mono mt-2 uppercase tracking-widest text-white/50 group-hover:text-primary">
                  {t("pdfDocument")}
                </span>
                <span className="text-xs mt-2 bg-primary/10 text-primary px-3 py-1 rounded-full border border-primary/20 opacity-0 group-hover:opacity-100 transition-all translate-y-2 group-hover:translate-y-0">
                  {t("clickToOpen")}
                </span>
              </div>
              <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]" />
            </button>
          ) : (
            /* Generic File Icon */
            <div className="h-40 w-full flex flex-col items-center justify-center text-gray-500 relative z-10">
              <span className="material-symbols-outlined text-6xl opacity-50">{"draft"}</span>
              <span className="text-xs font-mono mt-4 uppercase tracking-widest opacity-40">
                {t("previewNotAvailable")}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onDownload}
          data-testid="download-file-btn"
          className="flex-1 h-14 bg-primary hover:bg-primary-hover text-black text-sm font-black uppercase tracking-[0.2em] flex items-center justify-center gap-3 transition-all active:scale-[0.98] shadow-[0_0_20px_rgba(var(--primary-rgb),0.4)] hover:shadow-[0_0_30px_rgba(var(--primary-rgb),0.6)] z-10"
        >
          <span className="material-symbols-outlined !text-[20px]">{"download"}</span>
          Save
        </button>

        {"share" in navigator && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onShare}
              aria-label="Share file locally"
              className={`h-14 px-6 border transition-all active:scale-[0.95] flex items-center justify-center z-10 ${
                showShareFallback
                  ? "bg-surface border-white/10 text-white/50"
                  : "bg-surface-inset border-primary/30 text-primary hover:bg-primary/10"
              }`}
              title="Share Locally"
            >
              <span className="material-symbols-outlined">{"share"}</span>
            </button>

            {showShareFallback && (
              <button
                type="button"
                onClick={onTextShareFallback}
                className="h-10 px-4 bg-primary/20 border border-primary/40 text-primary text-xs font-bold uppercase tracking-wider animate-in fade-in slide-in-from-top-2"
              >
                {t("shareAsLink")}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {canUsePeerActions && onSendBack && (
          <button
            type="button"
            onClick={onSendBack}
            className="h-12 border border-primary/40 text-primary hover:bg-primary/10 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined !text-[18px]">{"north_east"}</span>
            Send Back
          </button>
        )}

        {canUsePeerActions && (
          <button
            type="button"
            onClick={handleSavePeer}
            className="h-12 border border-white/20 text-white hover:border-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined !text-[18px]">{"person_add"}</span>
            Save Peer
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          className="h-12 bg-surface border border-white/10 hover:bg-white/5 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
        >
          <span className="material-symbols-outlined !text-[18px]">{"refresh"}</span>
          Transfer Again
        </button>
      </div>

      {saveStatus === "saved" && (
        <p className="text-xs font-mono uppercase tracking-wider text-green-300 z-10">
          {t("peerSavedForLater")}
        </p>
      )}

      {saveStatus === "error" && (
        <p className="text-xs font-mono uppercase tracking-wider text-bauhaus-red z-10">
          {t("couldNotSavePeer")}
        </p>
      )}
    </div>
  );
}
