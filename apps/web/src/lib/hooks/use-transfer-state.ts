import { useSyncExternalStore } from "react";
import { store } from "@/lib/events/store";

export type TransferStatus =
  | "idle"
  | "connecting"
  | "offering"
  | "awaiting_acceptance"
  | "transferring"
  | "paused"
  | "complete"
  | "failed"
  | "cancelled";

export interface TransferState {
  status: TransferStatus;
  bytesTransferred: number;
  totalBytes: number;
  error?: string;
  speedBytesPerSecond?: number;
  estimatedSecondsRemaining?: number;
  pausedBy?: "local" | "remote";
  chunkSize?: number;
  windowSize?: number;
}

export type TransferAction = any;

export function useTransferState() {
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getServerSnapshot);

  return {
    state,
    dispatch: store.dispatch,

    // Convenience checkers
    isIdle: state.status === "idle",
    isConnecting:
      state.status === "connecting" ||
      state.status === "offering" ||
      state.status === "awaiting_acceptance",
    isTransferring: state.status === "transferring",
    isPaused: state.status === "paused",
    isComplete: state.status === "complete",
    isFailed: state.status === "failed",
    isCancelled: state.status === "cancelled",
    isActive: state.status === "transferring" || state.status === "paused",

    // Helper to calculate progress percentage (0-100)
    progress:
      state.totalBytes > 0
        ? Math.min(100, Math.max(0, (state.bytesTransferred / state.totalBytes) * 100))
        : 0,
  };
}
