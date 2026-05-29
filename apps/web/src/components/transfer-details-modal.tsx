"use client";

import { useTranslations } from "next-intl";
import { useState, useEffect } from "react";
import type { Transfer } from "@repo/types";
import { formatFileSize, logger } from "@repo/utils";
import { updateTransferStatus, deleteTransfer } from "@/lib/services/transfer-service";
import { getFile } from "@/lib/storage/db";
import Image from "next/image";
import { Modal } from "@/components/ui/modal";

interface TransferDetailsModalProps {
  transfer: Transfer;
  isOpen: boolean;
  currentUserId?: string;
  relatedPeerId?: string | null;
  onClose: () => void;
  onUpdate?: () => void;
  onRetryTransfer?: (transfer: Transfer) => void;
  onContinueWithPeer?: (transfer: Transfer) => void;
}

export default function TransferDetailsModal({
  transfer,
  isOpen,
  currentUserId,
  relatedPeerId,
  onClose,
  onUpdate,
  onRetryTransfer,
  onContinueWithPeer,
}: TransferDetailsModalProps) {
  const t = useTranslations("common");
  const [fileBlob, setFileBlob] = useState<Blob | null>(null);
  const [isCheckingFile, setIsCheckingFile] = useState(true);
  const [pendingAction, setPendingAction] = useState<"cancel" | "delete" | null>(null);
  const [isActionPending, setIsActionPending] = useState(false);

  useEffect(() => {
    if (isOpen && transfer.status === "complete") {
      setIsCheckingFile(true);
      getFile(transfer.id)
        .then((blob) => {
          setFileBlob(blob || null);
        })
        .catch((err) => {
          logger.error({ err }, "Failed to check file availability:");
          setFileBlob(null);
        })
        .finally(() => setIsCheckingFile(false));
    } else {
      setFileBlob(null);
      setIsCheckingFile(false);
    }
  }, [isOpen, transfer]);

  if (!isOpen) return null;

  const statusConfig: Record<string, { color: string; bg: string; label: string }> = {
    pending: { color: "text-yellow-400", bg: "bg-yellow-900/30", label: "Pending" },
    connecting: { color: "text-blue-400", bg: "bg-blue-900/30", label: "Connecting" },
    transferring: { color: "text-blue-400", bg: "bg-blue-900/30", label: "Transferring" },
    complete: { color: "text-green-400", bg: "bg-green-900/30", label: "Complete" },
    failed: { color: "text-red-400", bg: "bg-red-900/30", label: "Failed" },
    cancelled: { color: "text-gray-400", bg: "bg-gray-900/30", label: "Cancelled" },
  };

  let status = statusConfig.pending;
  switch (transfer.status) {
    case "connecting":
      status = statusConfig.connecting;
      break;
    case "transferring":
      status = statusConfig.transferring;
      break;
    case "complete":
      status = statusConfig.complete;
      break;
    case "failed":
      status = statusConfig.failed;
      break;
    case "cancelled":
      status = statusConfig.cancelled;
      break;
    case "pending":
    default:
      status = statusConfig.pending;
      break;
  }
  const isActive = ["pending", "connecting", "transferring"].includes(transfer.status);
  const isRetryable = transfer.status === "failed" || transfer.status === "cancelled";
  const retryLabel = transfer.sender_id === currentUserId ? t("retrySend") : t("retryReceive");

  // Determine preview type
  const ext = transfer.filename.split(".").pop()?.toLowerCase();
  const isImage = fileBlob && ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext || "");
  const isVideo = fileBlob && ["mp4", "webm", "ogg", "mov"].includes(ext || "");

  function getPreviewUrl() {
    if (!fileBlob) return "";
    return URL.createObjectURL(fileBlob);
  }

  async function confirmAction() {
    if (!pendingAction) return;

    setIsActionPending(true);
    if (pendingAction === "cancel") {
      await updateTransferStatus(transfer.id, "cancelled");
    } else {
      await deleteTransfer(transfer.id);
    }
    setIsActionPending(false);
    setPendingAction(null);
    onUpdate?.();
    onClose();
  }

  function handleDownload() {
    if (!fileBlob) return;
    const url = URL.createObjectURL(fileBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = transfer.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      ariaLabel={t("transferDetails")}
      backdropAriaLabel="Close transfer details dialog"
      containerClassName="fixed inset-0 z-50 flex items-center justify-center"
      backdropClassName="absolute inset-0 bg-black/70 backdrop-blur-sm"
      contentClassName="relative bg-surface border border-white/10 rounded-none shadow-2xl w-full max-w-lg mx-4 flex flex-col max-h-[90vh]"
    >
      {pendingAction ? (
        <div className="p-6 space-y-4">
          <h3 className="text-xl font-black uppercase tracking-tight text-white">
            {pendingAction === "cancel" ? t("cancelTransfer") : t("deleteTransferRecord")}
          </h3>
          <p className="text-sm text-gray-300">
            {pendingAction === "cancel" ? t("cancelTransferDesc") : t("deleteTransferDesc")}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              disabled={isActionPending}
              className="flex-1 h-11 border border-white/20 hover:border-white text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {t("back")}
            </button>
            <button
              type="button"
              onClick={() => {
                void confirmAction();
              }}
              disabled={isActionPending}
              className="flex-1 h-11 bg-bauhaus-red/20 border border-bauhaus-red/40 hover:bg-bauhaus-red/30 text-bauhaus-red text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
            >
              {isActionPending
                ? t("working")
                : pendingAction === "cancel"
                  ? t("cancelTransfer")
                  : t("delete")}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 shrink-0">
            <h3 className="text-lg font-bold text-white">{t("transferDetails")}</h3>
            <button
              type="button"
              aria-label="Close transfer details dialog"
              onClick={onClose}
              className="text-gray-400 hover:text-white transition-colors"
            >
              <span className="material-symbols-outlined">{"close"}</span>
            </button>
          </div>

          {/* Content - Scrollable */}
          <div className="p-6 space-y-6 overflow-y-auto">
            {/* File Info */}
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-primary/20 rounded-none flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-primary text-2xl">
                  {"description"}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-bold break-words [overflow-wrap:anywhere] leading-snug">
                  {transfer.filename}
                </p>
                <p className="text-gray-400 text-sm">{formatFileSize(transfer.file_size)}</p>
              </div>
            </div>

            {/* Status Badge */}
            <div className="flex items-center gap-3">
              <span className="text-gray-400 text-sm">{t("statusLabel")}</span>
              <span
                className={`px-3 py-1 rounded-full ${status.bg} ${status.color} text-sm font-bold`}
              >
                {status.label}
              </span>
            </div>

            {/* PREVIEW SECTION (Merged) */}
            {fileBlob && (
              <div className="bg-black/40 rounded-none border border-white/10 overflow-hidden">
                {isImage ? (
                  <div className="relative w-full h-48 sm:h-64">
                    <Image
                      src={getPreviewUrl()}
                      alt={transfer.filename}
                      fill
                      className="object-contain"
                      unoptimized // For blob URLs
                    />
                  </div>
                ) : isVideo ? (
                  <video src={getPreviewUrl()} controls className="w-full max-h-64 bg-black" />
                ) : (
                  <div className="p-8 flex flex-col items-center justify-center text-gray-500 gap-2">
                    <span className="material-symbols-outlined text-4xl">
                      {"insert_drive_file"}
                    </span>
                    <span className="text-xs uppercase tracking-widest">
                      {t("noPreviewAvailable")}
                    </span>
                  </div>
                )}
                <div className="p-3 bg-white/5 border-t border-white/10 flex justify-end">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="text-xs font-bold uppercase tracking-wider text-primary hover:text-white flex items-center gap-1 transition-colors"
                  >
                    <span className="material-symbols-outlined text-sm">{"download"}</span>
                    {t("downloadFile")}
                  </button>
                </div>
              </div>
            )}

            {/* Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-gray-500 mb-1">{t("created")}</p>
                <p className="text-white">{new Date(transfer.created_at).toLocaleString()}</p>
              </div>
              {transfer.completed_at && (
                <div>
                  <p className="text-gray-500 mb-1">{t("completed")}</p>
                  <p className="text-white">{new Date(transfer.completed_at).toLocaleString()}</p>
                </div>
              )}
              <div>
                <p className="text-gray-500 mb-1">{t("transferId")}</p>
                <p data-testid="transfer-id" className="text-white font-mono text-xs break-all">
                  {transfer.id}
                </p>
              </div>
            </div>

            {/* File Availability Notice (Conditional) */}
            {transfer.status === "complete" && !fileBlob && !isCheckingFile && (
              <div className="flex items-center gap-3 px-4 py-3 bg-gray-800/50 rounded-none border border-gray-700">
                <span className="material-symbols-outlined text-gray-400">{"info"}</span>
                <p className="text-gray-400 text-sm">{t("fileDetailsErased")}</p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="px-6 py-4 bg-black/30 flex flex-wrap gap-3 justify-end shrink-0">
            {isRetryable && onRetryTransfer && (
              <button
                type="button"
                onClick={() => onRetryTransfer(transfer)}
                className="w-full sm:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">{"refresh"}</span>
                {retryLabel}
              </button>
            )}
            {relatedPeerId && onContinueWithPeer && (
              <button
                type="button"
                onClick={() => onContinueWithPeer(transfer)}
                className="w-full sm:w-auto px-4 py-2 bg-primary text-black hover:bg-white rounded font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">{"north_east"}</span>
                {t("continueWithPeer")}
              </button>
            )}
            {isActive && (
              <button
                type="button"
                onClick={() => setPendingAction("cancel")}
                className="w-full sm:w-auto px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">{"cancel"}</span>
                {t("cancelTransfer")}
              </button>
            )}
            {!isActive && (
              <button
                type="button"
                onClick={() => setPendingAction("delete")}
                className="w-full sm:w-auto px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">{"delete"}</span>
                {t("deleteRecord")}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded font-bold text-sm transition-colors"
            >
              {t("closeWord")}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
