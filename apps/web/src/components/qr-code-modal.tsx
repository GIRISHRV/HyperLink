"use client";

import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";

interface QRCodeModalProps {
  isOpen: boolean;
  peerId: string;
  userId?: string;
  onClose: () => void;
}

export default function QRCodeModal({ isOpen, peerId, userId, onClose }: QRCodeModalProps) {
  const t = useTranslations("common");
  if (!isOpen) return null;

  const normalizedUserId = (userId || "").trim();
  const sharedLink = normalizedUserId
    ? `${window.location.origin}/send?userId=${encodeURIComponent(normalizedUserId)}`
    : peerId;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      ariaLabel="Scan Receiver Code"
      backdropAriaLabel="Close receiver code dialog"
      containerClassName="fixed inset-0 z-50 flex items-center justify-center p-4"
      backdropClassName="absolute inset-0 bg-black/80 backdrop-blur-sm"
      contentClassName="bg-surface border border-subtle-bauhaus max-w-md w-full p-5 sm:p-8 relative z-10"
    >
      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close receiver code panel"
        className="absolute top-4 right-4 text-white/50 hover:text-white transition-colors"
      >
        <span className="material-symbols-outlined text-2xl">{"close"}</span>
      </button>

      {/* Header */}
      <div className="text-center mb-6">
        <h2 className="text-2xl font-black uppercase tracking-tighter text-white mb-2">
          {t("scanWord")} <span className="text-primary">{t("receiverCode")}</span>
        </h2>
        <p className="text-muted text-sm font-mono">
          {t("useSender")}&apos;s camera to scan this code
        </p>
      </div>

      {/* QR Code */}
      <div className="bg-white p-4 sm:p-6 flex items-center justify-center mb-6">
        <QRCodeSVG value={sharedLink} size={220} level="H" includeMargin={false} />
      </div>

      {/* Manual Entry / Link */}
      <div className="bg-surface-inset border border-subtle-bauhaus p-4">
        <p className="text-muted text-xs font-bold uppercase tracking-wider mb-2">
          {normalizedUserId ? "Share Link" : "Manual Entry"}
        </p>
        <p className="text-white font-mono text-sm break-all">{sharedLink}</p>
      </div>

      {/* Close Button */}
      <button
        type="button"
        onClick={onClose}
        className="w-full mt-6 h-12 bg-primary hover:bg-primary-hover text-black font-bold uppercase tracking-wider transition-colors"
      >
        {t("closeWord")}
      </button>
    </Modal>
  );
}
