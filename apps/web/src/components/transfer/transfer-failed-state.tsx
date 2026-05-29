"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { isSecureContext } from "@/lib/utils/notification";
import type { PeerManager } from "@/lib/webrtc/peer-manager";
import type { RefObject } from "react";
import { parseError, getErrorInfo } from "@/lib/utils/error-messages";
import ErrorDisplay from "@/components/ui/error-display";
import { toast } from "sonner";

interface TransferFailedStateProps {
  error: string;
  peerManagerRef: RefObject<PeerManager | null>;
  onRetry: () => void;
  showCompatibilityAction?: boolean;
  onEnableCompatibilityMode?: () => void;
}

export default function TransferFailedState({
  error,
  peerManagerRef,
  onRetry,
  showCompatibilityAction = false,
  onEnableCompatibilityMode,
}: TransferFailedStateProps) {
  const t = useTranslations("common");
  const router = useRouter();
  const errorCode = parseError(error);
  const errorInfo = getErrorInfo(errorCode);
  const secureContext = isSecureContext();
  const networkStatus = typeof navigator !== "undefined" && navigator.onLine ? "ONLINE" : "OFFLINE";
  const signalingState = peerManagerRef.current?.getState()?.toUpperCase() || "UNKNOWN";

  const handleCopyDiagnostics = async () => {
    const report = [
      "HyperLink Transfer Diagnostics",
      `Timestamp: ${new Date().toISOString()}`,
      `SECURE_CONTEXT: ${String(secureContext).toUpperCase()}`,
      `NETWORK_STATUS: ${networkStatus}`,
      `SIGNALING_SERVER: ${signalingState}`,
      `ERROR_CODE: ${errorCode}`,
      `ERROR_MESSAGE: ${error || "No additional details available"}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(report);
      toast.success("Diagnostics copied.");
    } catch {
      toast.error("Could not copy diagnostics.");
    }
  };

  return (
    <div className="text-center py-12 max-w-2xl mx-auto">
      <div className="mb-6">
        <ErrorDisplay error={errorInfo} />
      </div>

      <div className="mb-8 p-4 bg-white/5 border border-white/10 text-left font-mono text-xs space-y-2">
        <p className="text-primary font-bold uppercase mb-2 flex items-center gap-2">
          <span className="material-symbols-outlined text-xs">{"analytics"}</span>
          Diagnostic Report
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 opacity-70">
          <p>{t("secureContextLabel")}</p>
          <p className={secureContext ? "text-green-400" : "text-bauhaus-red"}>
            {String(secureContext).toUpperCase()}
          </p>
          <p>{t("networkStatusLabel")}</p>
          <p className="text-white">{networkStatus}</p>
          <p>{t("signalingServerLabel")}</p>
          <p
            className={
              peerManagerRef.current?.getState() === "failed"
                ? "text-bauhaus-red"
                : "text-green-400"
            }
          >
            {signalingState}
          </p>
          <p>{t("errorCodeLabel")}</p>
          <p className="text-bauhaus-red">{errorCode}</p>
        </div>
        <p className="mt-4 text-xs text-white/30 italic break-words [overflow-wrap:anywhere]">
          {error || "No additional details available"}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 justify-center">
        <button
          type="button"
          onClick={() => {
            void handleCopyDiagnostics();
          }}
          className="w-full sm:w-auto px-8 py-4 border border-bauhaus-blue/40 hover:border-bauhaus-blue text-bauhaus-blue font-bold uppercase tracking-widest transition-all"
        >
          {t("copyDiagnostics")}
        </button>
        {showCompatibilityAction && onEnableCompatibilityMode && (
          <button
            type="button"
            onClick={onEnableCompatibilityMode}
            className="w-full sm:w-auto px-8 py-4 bg-bauhaus-blue hover:bg-blue-500 text-white font-black uppercase tracking-widest transition-all active:scale-95"
          >
            {t("enableCompatMode")}
          </button>
        )}
        <button
          type="button"
          onClick={onRetry}
          className="w-full sm:w-auto px-8 py-4 bg-primary hover:bg-white text-black font-black uppercase tracking-widest transition-all active:scale-95"
        >
          {errorInfo.action || "Try Again"}
        </button>
        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          className="w-full sm:w-auto px-8 py-4 border border-white/20 hover:border-white text-white font-bold uppercase tracking-widest transition-all"
        >
          {t("returnToHome")}
        </button>
      </div>
    </div>
  );
}
