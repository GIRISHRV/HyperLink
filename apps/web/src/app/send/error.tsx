"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { logger } from "@repo/utils";

export default function SendError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("sendError");

  useEffect(() => {
    logger.error({ error }, "Send route error caught:");
  }, [error]);

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 bg-surface-deep/50 border border-amber-500/30 rounded-lg min-h-[400px] max-w-2xl mx-auto w-full mt-10">
      <div className="w-16 h-16 bg-amber-500/10 border-2 border-amber-500 rounded-full flex items-center justify-center mb-6 text-amber-500 animate-pulse">
        <span className="material-symbols-outlined text-3xl">{"cloud_off"}</span>
      </div>

      <h2 className="text-xl font-bold uppercase tracking-wider text-white mb-2 text-center">
        {t("failed")}
      </h2>
      <p className="text-sm font-mono text-gray-400 text-center mb-8 max-w-md">
        {error.message || "Could not initialize the transfer context."}
      </p>

      <Button
        onClick={() => reset()}
        variant="outline"
        className="border-amber-500/50 hover:bg-amber-500/10 hover:text-amber-400"
      >
        <span className="material-symbols-outlined mr-2">{"refresh"}</span>
        {t("retry")}
      </Button>
    </div>
  );
}
