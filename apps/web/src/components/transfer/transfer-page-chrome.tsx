import AppHeader from "@/components/app-header";
import TransferAriaAnnouncer from "@/components/transfer/transfer-aria-announcer";
import TransferConfidenceStrip from "@/components/transfer/transfer-confidence-strip";
import { useTranslations } from "next-intl";

interface TransferPageChromeProps {
  flow: "send" | "receive";
  status: string;
  hasError: boolean;
  progressPercent?: number;
  peerId?: string;
  isPeerReady: boolean;
  compatibilityModeEnabled: boolean;
  encryptionEnabled: boolean;
  speedBytesPerSecond?: number;
  onBackCheck: () => boolean;
  controlsId: string;
  logsId: string;
  diagnosticsId: string;
  controlsLabel: string;
  logsLabel: string;
  diagnosticsLabel: string;
}

export default function TransferPageChrome({
  flow,
  status,
  hasError,
  progressPercent,
  peerId,
  isPeerReady,
  compatibilityModeEnabled,
  encryptionEnabled,
  speedBytesPerSecond,
  onBackCheck,
  controlsId,
  logsId,
  diagnosticsId,
  controlsLabel,
  logsLabel,
  diagnosticsLabel,
}: TransferPageChromeProps) {
  const t = useTranslations("common");

  return (
    <>
      <AppHeader
        variant="transfer"
        isPeerReady={isPeerReady}
        status={status}
        onBackCheck={onBackCheck}
      />

      <TransferAriaAnnouncer
        flow={flow}
        status={status}
        hasError={hasError}
        progressPercent={progressPercent}
      />

      <TransferConfidenceStrip
        flow={flow}
        status={status}
        peerId={peerId}
        isPeerReady={isPeerReady}
        compatibilityModeEnabled={compatibilityModeEnabled}
        encryptionEnabled={encryptionEnabled}
        speedBytesPerSecond={speedBytesPerSecond}
      />

      <nav className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:top-4 focus-within:right-4 focus-within:z-[210] bg-black/90 border border-white/20 p-3">
        <ul className="flex flex-col gap-2 text-xs uppercase tracking-wider font-bold">
          <li>
            <a href={`#${controlsId}`} className="text-primary hover:text-white">
              {t("skipTo", { label: controlsLabel })}
            </a>
          </li>
          <li>
            <a href={`#${logsId}`} className="text-primary hover:text-white">
              {t("skipTo", { label: logsLabel })}
            </a>
          </li>
          <li>
            <a href={`#${diagnosticsId}`} className="text-primary hover:text-white">
              {t("skipTo", { label: diagnosticsLabel })}
            </a>
          </li>
        </ul>
      </nav>
    </>
  );
}
