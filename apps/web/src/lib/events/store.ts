"use client";

import { setup, assign, createActor } from "xstate";
import { logger } from "@repo/utils";
import type { TransferStatus } from "@/lib/hooks/use-transfer-state";

export interface AppState {
  status: TransferStatus;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSecond?: number;
  estimatedSecondsRemaining?: number;
  chunkSize?: number;
  windowSize?: number;
  pausedBy?: "local" | "remote";

  // Identity and connection
  myPeerId: string;
  isPeerReady: boolean;
  targetPeerId: string;
  targetUserId: string | null;
  resolvedTargetUserId: string | null;
  lastSenderPeerId: string | null;
  lastSenderUserId: string | null;

  // File and offer details
  filename: string | null;
  fileSize: number;
  fileType: string | null;
  receivedBlob: Blob | null; // For completed received file
  transferId: string | null;
  pendingOffer: {
    filename: string;
    fileSize: number;
    fileType: string;
    dbTransferId?: string;
  } | null;

  // Cleanup progress
  cleanupProgress: { cleared: number; total: number } | null;

  // Dialog and suggestion states
  error?: string;
  showCancelModal: boolean;
  showPasswordModal: boolean;
  showQRScannerModal: boolean;
  showMyQRModal: boolean;
  showShareFallback: boolean;
  isCompatibilityModeEnabled: boolean;
  showCompatibilitySuggestion: boolean;

  // App-level logs
  logs: string[];
}

export type AppEvent =
  | { type: "PEER_INIT_START" }
  | { type: "PEER_INIT_SUCCESS"; myPeerId: string }
  | { type: "PEER_INIT_FAILURE"; error: string }
  | { type: "PEER_CONNECTED"; targetPeerId: string }
  | { type: "PEER_DISCONNECTED"; error: string }
  | { type: "ROUTE_REFRESHED"; targetPeerId: string; targetUserId: string | null }
  | { type: "COMPATIBILITY_MODE_TOGGLED"; enabled: boolean }
  | { type: "COMPATIBILITY_SUGGESTION_SHOWN"; shown: boolean }
  | { type: "FILE_SELECTED"; filename: string; fileSize: number; fileType: string }
  | { type: "FILE_REMOVED" }
  | { type: "OFFER_SENT" }
  | {
      type: "OFFER_RECEIVED";
      filename: string;
      fileSize: number;
      fileType: string;
      dbTransferId?: string;
    }
  | { type: "OFFER_ACCEPTED"; transferId?: string }
  | { type: "OFFER_REJECTED" }
  | { type: "TRANSFER_START"; totalBytes: number; transferId?: string }
  | {
      type: "TRANSFER_PROGRESS";
      bytesTransferred: number;
      speed?: number;
      remaining?: number;
      chunkSize?: number;
      windowSize?: number;
    }
  | { type: "TRANSFER_PAUSE"; pausedBy: "local" | "remote" }
  | { type: "TRANSFER_RESUME" }
  | { type: "TRANSFER_COMPLETE"; receivedBlob?: Blob }
  | { type: "TRANSFER_FAILED"; error: string }
  | { type: "TRANSFER_CANCEL" }
  | { type: "RESET_SESSION"; logsKeepCount?: boolean }
  | { type: "RESET_ALL" }
  | { type: "CLEANUP_PROGRESS"; cleared: number; total: number }
  | { type: "SET_PASSWORD"; hasPassword: boolean }
  | {
      type: "DIALOG_TOGGLE";
      dialogName: "cancel" | "password" | "qrScanner" | "myQR" | "shareFallback";
      visible: boolean;
    }
  | { type: "LOG_ADDED"; message: string }
  | { type: "SET_RESOLVED_TARGET_USER"; userId: string | null }
  | { type: "SET_LAST_SENDER"; peerId: string | null; userId: string | null }
  | { type: "CONNECT" }
  | { type: "OFFER"; filename?: string; fileSize?: number; fileType?: string }
  | { type: "ACCEPT"; transferId?: string }
  | { type: "REJECT" }
  | { type: "START"; totalBytes?: number; transferId?: string }
  | {
      type: "PROGRESS";
      bytesTransferred: number;
      speed?: number;
      remaining?: number;
      chunkSize?: number;
      windowSize?: number;
    }
  | { type: "PAUSE"; pausedBy?: "local" | "remote" }
  | { type: "RESUME" }
  | { type: "COMPLETE"; receivedBlob?: Blob }
  | { type: "FAIL"; error?: string }
  | { type: "CANCEL" }
  | { type: "RESET" }
  | { type: "START_TRANSFER"; totalBytes?: number }
  | { type: "AWAIT_ACCEPTANCE" };

const initialContext = {
  bytesTransferred: 0,
  totalBytes: 0,
  speedBytesPerSecond: undefined,
  estimatedSecondsRemaining: undefined,
  chunkSize: undefined,
  windowSize: undefined,
  pausedBy: undefined,
  myPeerId: "",
  isPeerReady: false,
  targetPeerId: "",
  targetUserId: null as string | null,
  resolvedTargetUserId: null as string | null,
  lastSenderPeerId: null as string | null,
  lastSenderUserId: null as string | null,
  filename: null as string | null,
  fileSize: 0,
  fileType: null as string | null,
  receivedBlob: null as Blob | null,
  transferId: null as string | null,
  pendingOffer: null as {
    filename: string;
    fileSize: number;
    fileType: string;
    dbTransferId?: string;
  } | null,
  cleanupProgress: null as { cleared: number; total: number } | null,
  error: undefined as string | undefined,
  showCancelModal: false,
  showPasswordModal: false,
  showQRScannerModal: false,
  showMyQRModal: false,
  showShareFallback: false,
  isCompatibilityModeEnabled: false,
  showCompatibilitySuggestion: false,
  logs: [] as string[],
};

export const transferMachine = setup({
  types: {} as {
    context: typeof initialContext;
    events: AppEvent;
  },
}).createMachine({
  id: "transfer",
  context: initialContext,
  initial: "idle",
  on: {
    PEER_INIT_START: {
      actions: assign({
        isPeerReady: false,
        error: undefined,
      }),
    },
    PEER_INIT_SUCCESS: {
      actions: assign({
        myPeerId: ({ event }) => (event as any).myPeerId,
        isPeerReady: true,
        error: undefined,
      }),
    },
    PEER_INIT_FAILURE: {
      actions: assign({
        isPeerReady: false,
        error: ({ event }) => (event as any).error,
      }),
    },
    ROUTE_REFRESHED: {
      actions: assign({
        targetPeerId: ({ event }) => (event as any).targetPeerId,
        targetUserId: ({ event }) => (event as any).targetUserId,
      }),
    },
    COMPATIBILITY_MODE_TOGGLED: {
      actions: assign({
        isCompatibilityModeEnabled: ({ event }) => (event as any).enabled,
        showCompatibilitySuggestion: false,
      }),
    },
    COMPATIBILITY_SUGGESTION_SHOWN: {
      actions: assign({
        showCompatibilitySuggestion: ({ event }) => (event as any).shown,
      }),
    },
    FILE_SELECTED: {
      actions: assign({
        filename: ({ event }) => (event as any).filename,
        fileSize: ({ event }) => (event as any).fileSize,
        fileType: ({ event }) => (event as any).fileType,
      }),
    },
    FILE_REMOVED: {
      actions: assign({
        filename: null,
        fileSize: 0,
        fileType: null,
      }),
    },
    CLEANUP_PROGRESS: {
      actions: assign({
        cleanupProgress: ({ event }) => ({
          cleared: (event as any).cleared,
          total: (event as any).total,
        }),
      }),
    },
    DIALOG_TOGGLE: {
      actions: assign(({ event }) => {
        const ev = event as any;
        const updates = {} as any;
        if (ev.dialogName === "cancel") updates.showCancelModal = ev.visible;
        if (ev.dialogName === "password") updates.showPasswordModal = ev.visible;
        if (ev.dialogName === "qrScanner") updates.showQRScannerModal = ev.visible;
        if (ev.dialogName === "myQR") updates.showMyQRModal = ev.visible;
        if (ev.dialogName === "shareFallback") updates.showShareFallback = ev.visible;
        return updates;
      }),
    },
    LOG_ADDED: {
      actions: assign({
        logs: ({ context, event }) => [...context.logs, (event as any).message],
      }),
    },
    SET_RESOLVED_TARGET_USER: {
      actions: assign({
        resolvedTargetUserId: ({ event }) => (event as any).userId,
      }),
    },
    SET_LAST_SENDER: {
      actions: assign({
        lastSenderPeerId: ({ event }) => (event as any).peerId,
        lastSenderUserId: ({ event }) => (event as any).userId,
      }),
    },
    RESET_ALL: {
      target: ".idle",
      actions: assign(() => ({ ...initialContext })),
    },
    RESET: {
      target: ".idle",
      actions: assign(() => ({
        bytesTransferred: 0,
        totalBytes: 0,
        speedBytesPerSecond: undefined,
        estimatedSecondsRemaining: undefined,
        chunkSize: undefined,
        windowSize: undefined,
        pausedBy: undefined,
        filename: null,
        fileSize: 0,
        fileType: null,
        receivedBlob: null,
        transferId: null,
        pendingOffer: null,
        cleanupProgress: null,
        error: undefined,
        showCancelModal: false,
        showPasswordModal: false,
        showQRScannerModal: false,
        showMyQRModal: false,
        showShareFallback: false,
        logs: [],
      })),
    },

    RESET_SESSION: {
      target: ".idle",
      actions: assign(({ context, event }) => ({
        bytesTransferred: 0,
        totalBytes: 0,
        speedBytesPerSecond: undefined,
        estimatedSecondsRemaining: undefined,
        chunkSize: undefined,
        windowSize: undefined,
        pausedBy: undefined,
        filename: null,
        fileSize: 0,
        fileType: null,
        receivedBlob: null,
        transferId: null,
        pendingOffer: null,
        cleanupProgress: null,
        error: undefined,
        showCancelModal: false,
        showPasswordModal: false,
        showQRScannerModal: false,
        showMyQRModal: false,
        showShareFallback: false,
        logs: (event as any).logsKeepCount ? context.logs : [],
      })),
    },
    PEER_CONNECTED: {
      target: ".connecting",
      actions: assign({
        targetPeerId: ({ event }) => (event as any).targetPeerId,
        error: undefined,
      }),
    },
    CONNECT: {
      target: ".connecting",
      actions: assign({
        error: undefined,
      }),
    },
    PEER_DISCONNECTED: {
      target: ".failed",
      actions: assign({
        error: ({ event }) => (event as any).error,
      }),
    },
    OFFER_RECEIVED: {
      target: ".offering",
      actions: assign({
        pendingOffer: ({ event }) => ({
          filename: (event as any).filename,
          fileSize: (event as any).fileSize,
          fileType: (event as any).fileType,
          dbTransferId: (event as any).dbTransferId,
        }),
        error: undefined,
      }),
    },
    OFFER: {
      target: ".offering",
      actions: assign(({ context }) => ({
        pendingOffer: {
          filename: context.filename || "",
          fileSize: context.fileSize || 0,
          fileType: context.fileType || "",
        },
        error: undefined,
      })),
    },
    OFFER_SENT: {
      target: ".awaiting_acceptance",
      actions: assign({
        error: undefined,
      }),
    },
    AWAIT_ACCEPTANCE: {
      target: ".awaiting_acceptance",
      actions: assign({
        error: undefined,
      }),
    },
    OFFER_ACCEPTED: {
      target: ".transferring",
      actions: assign({
        pendingOffer: null,
        transferId: ({ event }) => (event as any).transferId ?? null,
        error: undefined,
      }),
    },
    ACCEPT: {
      target: ".transferring",
      actions: assign({
        pendingOffer: null,
        transferId: ({ event }) => (event as any).transferId ?? null,
        error: undefined,
      }),
    },
    OFFER_REJECTED: {
      target: ".failed",
      actions: assign({
        pendingOffer: null,
        error: "Transfer rejected by receiver",
      }),
    },
    REJECT: {
      target: ".failed",
      actions: assign({
        pendingOffer: null,
        error: "Transfer rejected by receiver",
      }),
    },
    TRANSFER_START: {
      target: ".transferring",
      actions: assign({
        totalBytes: ({ event }) => (event as any).totalBytes,
        bytesTransferred: 0,
        transferId: ({ event }) => (event as any).transferId ?? null,
        error: undefined,
        pausedBy: undefined,
      }),
    },
    START_TRANSFER: {
      target: ".transferring",
      actions: assign({
        totalBytes: ({ event }) => (event as any).totalBytes || 0,
        bytesTransferred: 0,
        transferId: ({ event }) => (event as any).transferId ?? null,
        error: undefined,
        pausedBy: undefined,
      }),
    },
    TRANSFER_COMPLETE: {
      target: ".complete",
      actions: assign(({ context, event }) => ({
        bytesTransferred: context.totalBytes,
        receivedBlob: (event as any).receivedBlob ?? context.receivedBlob,
        error: undefined,
      })),
    },
    COMPLETE: {
      target: ".complete",
      actions: assign(({ context, event }) => ({
        bytesTransferred: context.totalBytes,
        receivedBlob: (event as any).receivedBlob ?? context.receivedBlob,
        error: undefined,
      })),
    },
    TRANSFER_FAILED: {
      target: ".failed",
      actions: assign({
        error: ({ event }) => (event as any).error,
      }),
    },
    FAIL: {
      target: ".failed",
      actions: assign({
        error: ({ event }) => (event as any).error || "Failed",
      }),
    },
    TRANSFER_CANCEL: {
      target: ".cancelled",
    },
    CANCEL: {
      target: ".cancelled",
    },
  },
  states: {
    idle: {},
    connecting: {},
    offering: {},
    awaiting_acceptance: {},
    transferring: {
      on: {
        TRANSFER_PAUSE: {
          target: "paused",
          actions: assign({
            pausedBy: ({ event }) => (event as any).pausedBy,
          }),
        },
        PAUSE: {
          target: "paused",
          actions: assign({
            pausedBy: ({ event }) => (event as any).pausedBy || "local",
          }),
        },
        TRANSFER_PROGRESS: {
          actions: assign({
            bytesTransferred: ({ event }) => (event as any).bytesTransferred,
            speedBytesPerSecond: ({ context, event }) =>
              (event as any).speed ?? context.speedBytesPerSecond,
            estimatedSecondsRemaining: ({ context, event }) =>
              (event as any).remaining ?? context.estimatedSecondsRemaining,
            chunkSize: ({ context, event }) => (event as any).chunkSize ?? context.chunkSize,
            windowSize: ({ context, event }) => (event as any).windowSize ?? context.windowSize,
          }),
        },
        PROGRESS: {
          actions: assign({
            bytesTransferred: ({ event }) => (event as any).bytesTransferred,
            speedBytesPerSecond: ({ context, event }) =>
              (event as any).speed ?? context.speedBytesPerSecond,
            estimatedSecondsRemaining: ({ context, event }) =>
              (event as any).remaining ?? context.estimatedSecondsRemaining,
            chunkSize: ({ context, event }) => (event as any).chunkSize ?? context.chunkSize,
            windowSize: ({ context, event }) => (event as any).windowSize ?? context.windowSize,
          }),
        },
      },
    },
    paused: {
      on: {
        TRANSFER_RESUME: {
          target: "transferring",
          actions: assign({
            pausedBy: undefined,
          }),
        },
        RESUME: {
          target: "transferring",
          actions: assign({
            pausedBy: undefined,
          }),
        },
        TRANSFER_PROGRESS: {
          actions: assign({
            bytesTransferred: ({ event }) => (event as any).bytesTransferred,
            speedBytesPerSecond: ({ context, event }) =>
              (event as any).speed ?? context.speedBytesPerSecond,
            estimatedSecondsRemaining: ({ context, event }) =>
              (event as any).remaining ?? context.estimatedSecondsRemaining,
            chunkSize: ({ context, event }) => (event as any).chunkSize ?? context.chunkSize,
            windowSize: ({ context, event }) => (event as any).windowSize ?? context.windowSize,
          }),
        },
        PROGRESS: {
          actions: assign({
            bytesTransferred: ({ event }) => (event as any).bytesTransferred,
            speedBytesPerSecond: ({ context, event }) =>
              (event as any).speed ?? context.speedBytesPerSecond,
            estimatedSecondsRemaining: ({ context, event }) =>
              (event as any).remaining ?? context.estimatedSecondsRemaining,
            chunkSize: ({ context, event }) => (event as any).chunkSize ?? context.chunkSize,
            windowSize: ({ context, event }) => (event as any).windowSize ?? context.windowSize,
          }),
        },
      },
    },
    complete: {},
    failed: {},
    cancelled: {},
  },
});

export const actor = createActor(transferMachine);
actor.start();

export const serverState: AppState = {
  status: "idle" as TransferStatus,
  ...initialContext,
};

export class AppStore {
  private lastSnapshot: any = null;
  private cachedState: AppState | null = null;

  getState = (): AppState => {
    const snapshot = actor.getSnapshot();
    if (snapshot === this.lastSnapshot && this.cachedState) {
      return this.cachedState;
    }
    this.lastSnapshot = snapshot;
    this.cachedState = {
      status: snapshot.value as TransferStatus,
      ...snapshot.context,
    } as AppState;
    return this.cachedState;
  };

  getServerSnapshot = (): AppState => {
    return serverState;
  };

  subscribe = (listener: () => void) => {
    const sub = actor.subscribe(() => {
      listener();
    });
    return () => sub.unsubscribe();
  };

  dispatch = (event: AppEvent) => {
    if (process.env.NODE_ENV !== "production") {
      logger.debug({ event }, `[XSTATE EVENT] ${event.type}`);
    }
    actor.send(event);
  };

  dispatchWithoutLogging = (event: AppEvent) => {
    actor.send(event);
  };

  reset = () => {
    actor.send({ type: "RESET_ALL" });
  };

  replayEvents = (events: AppEvent[]) => {
    this.reset();
    events.forEach((ev) => {
      this.dispatchWithoutLogging(ev);
    });
  };
}

export const store = new AppStore();
