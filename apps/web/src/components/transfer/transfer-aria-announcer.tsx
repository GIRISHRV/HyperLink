"use client";

import { useMemo } from "react";

interface TransferAriaAnnouncerProps {
  flow: "send" | "receive";
  status: string;
  hasError: boolean;
  progressPercent?: number;
}

function buildAnnouncement(
  flow: "send" | "receive",
  status: string,
  hasError: boolean,
  progressPercent?: number
) {
  if (hasError || status === "failed") {
    return `${flow} transfer failed. Open recovery actions to retry.`;
  }

  if (status === "complete") {
    return `${flow} transfer completed successfully.`;
  }

  if (status === "paused") {
    return `${flow} transfer paused.`;
  }

  if (status === "transferring") {
    const rounded = typeof progressPercent === "number" ? Math.round(progressPercent) : null;
    return rounded === null
      ? `${flow} transfer in progress.`
      : `${flow} transfer in progress at ${rounded} percent.`;
  }

  if (status === "connecting") {
    return `${flow} route is connecting.`;
  }

  if (status === "awaiting_acceptance" || status === "offering") {
    return `${flow} route is waiting for peer confirmation.`;
  }

  return `${flow} setup ready.`;
}

export default function TransferAriaAnnouncer({
  flow,
  status,
  hasError,
  progressPercent,
}: TransferAriaAnnouncerProps) {
  const message = useMemo(
    () => buildAnnouncement(flow, status, hasError, progressPercent),
    [flow, hasError, progressPercent, status]
  );

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      data-testid="transfer-aria-announcer"
    >
      {message}
    </div>
  );
}
