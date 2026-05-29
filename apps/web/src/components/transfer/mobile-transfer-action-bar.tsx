"use client";

interface MobileTransferActionBarProps {
  isPaused: boolean;
  pausedBy?: "local" | "remote";
  onPauseResume: () => void;
  onCancel: () => void;
}

export default function MobileTransferActionBar({
  isPaused,
  pausedBy,
  onPauseResume,
  onCancel,
}: MobileTransferActionBarProps) {
  const pauseLabel = isPaused
    ? pausedBy === "remote"
      ? "Paused by Peer"
      : "Resume Transfer"
    : "Pause Transfer";

  return (
    <div
      className="md:hidden fixed inset-x-0 bottom-0 z-50 border-t border-subtle bg-surface/95 backdrop-blur-md"
      role="region"
      aria-label="Mobile transfer actions"
      data-testid="mobile-transfer-actions"
    >
      <div className="grid grid-cols-2 gap-2 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        <button
          type="button"
          onClick={onPauseResume}
          disabled={isPaused && pausedBy === "remote"}
          className={`h-11 border text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${
            isPaused && pausedBy === "remote"
              ? "bg-surface text-muted border-subtle-bauhaus cursor-not-allowed"
              : isPaused
                ? "bg-primary text-black border-primary hover:bg-white"
                : "bg-transparent text-white border-white/20 hover:border-white hover:bg-white/5"
          }`}
        >
          <span className="material-symbols-outlined !text-[18px]">
            {isPaused ? (pausedBy === "remote" ? "pause_circle" : "play_arrow") : "pause"}
          </span>
          {pauseLabel}
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="h-11 bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20 hover:border-red-500/50 text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors"
        >
          <span className="material-symbols-outlined !text-[18px]">{"block"}</span>
          Cancel
        </button>
      </div>
    </div>
  );
}
