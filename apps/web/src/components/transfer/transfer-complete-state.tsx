"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { savePeerByUser } from "@/lib/utils/saved-peers";
import { savePeerRemoteByUser } from "@/lib/services/saved-peers-service";

interface TransferCompleteStateProps {
  fileName: string;
  onReset: () => void;
  peerUserId?: string;
  lastKnownPeerId?: string | null;
  onSendBack?: () => void;
}

export default function TransferCompleteState({
  fileName,
  onReset,
  peerUserId,
  lastKnownPeerId,
  onSendBack,
}: TransferCompleteStateProps) {
  const t = useTranslations("common");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">("idle");
  const canUsePeerActions = Boolean(peerUserId?.trim());

  useEffect(() => {
    setSaveStatus("idle");
  }, [peerUserId]);

  function handleSavePeer() {
    if (!peerUserId?.trim()) {
      setSaveStatus("error");
      return;
    }

    const wasSaved = savePeerByUser(peerUserId, {
      lastKnownPeerId: lastKnownPeerId || null,
      lastKnownMode: "receive",
    });
    setSaveStatus(wasSaved ? "saved" : "error");

    if (wasSaved) {
      void savePeerRemoteByUser(peerUserId, {
        lastKnownPeerId: lastKnownPeerId || null,
        lastKnownMode: "receive",
      });
    }
  }

  return (
    <div className="text-center py-12">
      <div className="w-16 h-16 mx-auto mb-4 bg-green-500 flex items-center justify-center">
        <span className="material-symbols-outlined text-3xl text-white">{"check"}</span>
      </div>
      <h3 className="text-2xl font-bold text-white mb-2 uppercase">{t("transferComplete")}</h3>
      <p className="text-gray-400 mb-6 font-mono text-sm">
        <span className="break-words [overflow-wrap:anywhere]">{fileName}</span> has been sent
        successfully
      </p>

      <div className="flex flex-wrap justify-center gap-3">
        {canUsePeerActions && onSendBack && (
          <button
            type="button"
            onClick={onSendBack}
            className="px-5 py-3 border border-primary/50 text-primary text-xs font-bold uppercase tracking-wider hover:bg-primary/15 transition-colors"
          >
            {t("sendBack")}
          </button>
        )}

        {canUsePeerActions && (
          <button
            type="button"
            onClick={handleSavePeer}
            className="px-5 py-3 border border-white/25 text-white text-xs font-bold uppercase tracking-wider hover:border-white transition-colors"
          >
            {t("savePeer")}
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          className="px-6 py-3 bg-primary hover:bg-white text-black font-semibold transition-colors"
        >
          {t("transferAgain")}
        </button>
      </div>

      {saveStatus === "saved" && (
        <p className="mt-4 text-xs font-mono uppercase tracking-wider text-green-300">
          {t("peerSavedForLater")}
        </p>
      )}

      {saveStatus === "error" && (
        <p className="mt-4 text-xs font-mono uppercase tracking-wider text-bauhaus-red">
          {t("couldNotSavePeer")}
        </p>
      )}
    </div>
  );
}
