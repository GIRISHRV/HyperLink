"use client";

import { isSecureContext } from "@/lib/utils/notification";
import { useTranslations } from "next-intl";
import type { PeerManager } from "@/lib/webrtc/peer-manager";
import type { RefObject } from "react";

interface DiagnosticPanelProps {
  peerManagerRef: RefObject<PeerManager | null>;
  onClear: () => void;
  error: string;
}

export default function DiagnosticPanel({ peerManagerRef, onClear, error }: DiagnosticPanelProps) {
  const t = useTranslations("common");
  return (
    <div className="bg-bauhaus-red/10 border border-bauhaus-red/30 p-4 space-y-4">
      <p className="text-bauhaus-red text-sm font-mono border-b border-bauhaus-red/20 pb-2">
        {error}
      </p>

      {/* Hide diagnostic details for simple incorrect password errors */}
      {error !== "Incorrect password. The transfer was cancelled." && (
        <div className="text-left font-mono text-xs text-muted space-y-1 bg-black/40 p-3">
          <p className="text-primary font-bold uppercase mb-2">{t("diagnosticData")}</p>
          <div className="grid grid-cols-2 gap-x-2">
            <p>{t("secureContext")}</p>
            <p className={isSecureContext() ? "text-green-400" : "text-bauhaus-red"}>
              {String(isSecureContext()).toUpperCase()}
            </p>
            <p>{t("networkWord")}</p>
            <p className="text-white">{navigator.onLine ? "ONLINE" : "OFFLINE"}</p>
            <p>{t("peerStatus")}</p>
            <p
              className={
                peerManagerRef.current?.getState() === "failed"
                  ? "text-bauhaus-red"
                  : "text-green-400"
              }
            >
              {peerManagerRef.current?.getState()?.toUpperCase() || "UNKNOWN"}
            </p>
          </div>
          <p className="mt-3 text-xs text-white/30 italic">{t("tipSafariWebrtc")}</p>
        </div>
      )}

      <button
        onClick={onClear}
        className="w-full py-2 bg-bauhaus-red/20 hover:bg-bauhaus-red/40 text-bauhaus-red text-xs font-bold uppercase tracking-widest transition-colors"
      >
        {t("clearError")}
      </button>
    </div>
  );
}
