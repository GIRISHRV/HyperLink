"use client";

import { useEffect, useMemo, useState } from "react";

interface TransferStageGuideProps {
  flow: "send" | "receive";
  status: string;
  isPeerReady: boolean;
}

interface StageGuideContent {
  key: string;
  title: string;
  description: string;
  bullets: string[];
}

function resolveStageGuideContent(
  flow: "send" | "receive",
  status: string,
  isPeerReady: boolean
): StageGuideContent {
  if (status === "failed") {
    return {
      key: `${flow}-recovery`,
      title: "What happened",
      description: "The transfer path failed before completion.",
      bullets: [
        "Retry with the same route first.",
        "If retry fails, enable compatibility mode and retry.",
      ],
    };
  }

  if (status === "transferring" || status === "paused") {
    return {
      key: `${flow}-progress`,
      title: "Transfer is active",
      description: "Keep this tab open until the transfer completes.",
      bullets: [
        "Use Pause if network quality drops.",
        "Use Cancel only when you need to fully stop this session.",
      ],
    };
  }

  if (status === "connecting" || status === "awaiting_acceptance" || status === "offering") {
    return {
      key: `${flow}-handshake`,
      title: "Handshake in progress",
      description: "HyperLink is setting up a secure route with your peer.",
      bullets: [
        "Confirm both sides are on Send/Receive screens.",
        "If this stalls, refresh route or switch compatibility mode.",
      ],
    };
  }

  return {
    key: `${flow}-setup`,
    title: flow === "send" ? "Start your transfer" : "Prepare to receive",
    description:
      flow === "send"
        ? "Pick a file and set a valid receiver route."
        : "Share your receiver code and wait for an incoming offer.",
    bullets: [
      isPeerReady ? "Connection is ready." : "Wait for readiness before starting.",
      flow === "send"
        ? "You can scan a link or paste a receiver code."
        : "Use QR or Copy Code to share quickly.",
    ],
  };
}

export default function TransferStageGuide({ flow, status, isPeerReady }: TransferStageGuideProps) {
  const content = useMemo(
    () => resolveStageGuideContent(flow, status, isPeerReady),
    [flow, isPeerReady, status]
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const storageKey = `hl_stage_guide_dismissed_${content.key}`;
    setDismissed(
      typeof window !== "undefined" && window.localStorage.getItem(storageKey) === "true"
    );
  }, [content.key]);

  if (dismissed) {
    return null;
  }

  return (
    <section
      className="border border-white/10 bg-surface/60 p-4 ui-elevation-soft"
      data-testid="transfer-stage-guide"
      aria-label="Transfer guidance"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-white">
            {content.title}
          </h2>
          <p className="text-xs text-gray-300 mt-1">{content.description}</p>
          <ul className="mt-2 space-y-1">
            {content.bullets.map((item) => (
              <li key={item} className="text-xs text-gray-400">
                • {item}
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          aria-label="Dismiss transfer guidance"
          onClick={() => {
            const storageKey = `hl_stage_guide_dismissed_${content.key}`;
            if (typeof window !== "undefined") {
              window.localStorage.setItem(storageKey, "true");
            }
            setDismissed(true);
          }}
          className="text-gray-400 hover:text-white transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]">{"close"}</span>
        </button>
      </div>
    </section>
  );
}
