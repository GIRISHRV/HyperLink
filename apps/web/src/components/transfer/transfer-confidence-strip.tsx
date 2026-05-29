"use client";

import { useTranslations } from "next-intl";
interface TransferConfidenceStripProps {
  flow: "send" | "receive";
  status: string;
  peerId?: string | null;
  isPeerReady: boolean;
  compatibilityModeEnabled?: boolean;
  encryptionEnabled?: boolean;
  speedBytesPerSecond?: number;
  className?: string;
}

function getStabilityStatus(status: string, isPeerReady: boolean) {
  if (status === "transferring") {
    return { label: "Stable", tone: "ui-status-chip-success" };
  }

  if (status === "paused") {
    return { label: "Paused", tone: "ui-status-chip-warning" };
  }

  if (status === "failed") {
    return { label: "Recovering", tone: "ui-status-chip-danger" };
  }

  if (isPeerReady) {
    return { label: "Ready", tone: "ui-status-chip-info" };
  }

  return { label: "Initializing", tone: "ui-status-chip-warning" };
}

function getLatencyTier(status: string, speedBytesPerSecond?: number) {
  if (status !== "transferring" || !speedBytesPerSecond) {
    return "Unknown";
  }

  if (speedBytesPerSecond >= 3 * 1024 * 1024) {
    return "Low";
  }

  if (speedBytesPerSecond >= 1 * 1024 * 1024) {
    return "Medium";
  }

  return "High";
}

export default function TransferConfidenceStrip({
  flow,
  status,
  peerId,
  isPeerReady,
  compatibilityModeEnabled = false,
  encryptionEnabled = false,
  speedBytesPerSecond,
  className = "",
}: TransferConfidenceStripProps) {
  const t = useTranslations("common");
  const stability = getStabilityStatus(status, isPeerReady);
  const latencyTier = getLatencyTier(status, speedBytesPerSecond);
  const identityLabel = peerId ? `${peerId.slice(0, 8)}...${peerId.slice(-4)}` : t("notLinked");

  return (
    <section
      aria-label="Transfer confidence strip"
      className={`border-b border-white/10 bg-surface/70 backdrop-blur-md ${className}`}
      data-testid="transfer-confidence-strip"
    >
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-3 flex flex-wrap items-center gap-2 md:gap-3">
        <span className="ui-status-chip ui-status-chip-info">
          {flow === "send" ? t("sendRoute") : t("receiveRoute")}
        </span>
        <span className={`ui-status-chip ${stability.tone}`}>
          {t("stability")} {stability.label}
        </span>
        <span className="ui-status-chip ui-status-chip-info">
          {t("routeLabel")}
          {compatibilityModeEnabled ? t("relayPreferred") : t("directAndRelay")}
        </span>
        <span className="ui-status-chip ui-status-chip-info">
          {t("latencyTier")} {latencyTier}
        </span>
        <span className="ui-status-chip ui-status-chip-info">
          {t("encryptionLabel")}
          {encryptionEnabled ? t("enabled") : t("defaultSecure")}
        </span>
        <span className="ui-status-chip ui-status-chip-info">
          {t("peerLabel")} {identityLabel}
        </span>
      </div>
    </section>
  );
}
