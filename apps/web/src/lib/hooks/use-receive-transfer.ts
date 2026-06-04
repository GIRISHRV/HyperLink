import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { PeerManager } from "@/lib/webrtc/peer-manager";
import { createPresenceSessionId } from "@/lib/utils/session-id";
import { FileReceiver } from "@/lib/transfer/receiver";
import { getIceServers, getPeerConfigAsync } from "@/lib/config/webrtc";
import { claimTransferAsReceiver, updateTransferStatus } from "@/lib/services/transfer-service";
import { useTransferGuard } from "@/lib/hooks/use-transfer-guard";
import { useTransferState } from "@/lib/hooks/use-transfer-state";
import { useWakeLock } from "@/lib/hooks/use-wake-lock";
import { useHaptics } from "@/lib/hooks/use-haptics";
import {
  requestNotificationPermission,
  notifyTransferComplete,
  playErrorSound,
  playSuccessSound,
  isSecureContext,
} from "@/lib/utils/notification";
import { logger } from "@repo/utils";
import { getMimeType } from "@/lib/utils/mime";
import { supabase } from "@/lib/supabase/client";
import { validatePeerMessage } from "@/lib/utils/peer-message-validator";
import {
  clearOwnPresenceIfSessionMatches,
  resolvePeerPresenceByPeerId,
  updateUserPresence,
  type PeerPresenceMode,
} from "@/lib/services/profile-service";
import {
  markFlowAttempted,
  markFlowEntered,
  resetFlowTracking,
  trackCancelReason,
  trackFirstSuccessIfNeeded,
  trackRetryPathway,
  trackSetupDropoff,
} from "@/lib/monitoring/ui-observability";
import type { PeerMessage, TransferProgress, ChunkPayload, FileOfferPayload } from "@repo/types";
import type { DataConnection } from "peerjs";

export interface PendingOffer {
  filename: string;
  fileSize: number;
  fileType: string;
  connection: DataConnection;
  message: PeerMessage<FileOfferPayload>;
  dbTransferId?: string;
  password?: string;
}

interface UseReceiveTransferOptions {
  user: { id: string } | null;
  onData?: (data: unknown) => void;
  onLog?: (msg: string) => void;
}

export function useReceiveTransfer({ user, onData, onLog }: UseReceiveTransferOptions) {
  const { state: transferState, dispatch: dispatchTransfer } = useTransferState();

  // Centralized store properties projected via transferState
  const myPeerId = transferState.myPeerId;
  const error = transferState.error || "";

  const progress: TransferProgress | null = useMemo(
    () =>
      transferState.totalBytes > 0
        ? {
            transferId: transferState.transferId || "",
            bytesTransferred: transferState.bytesTransferred,
            totalBytes: transferState.totalBytes,
            percentage: Math.min(
              100,
              Math.max(0, (transferState.bytesTransferred / transferState.totalBytes) * 100)
            ),
            speed: transferState.speedBytesPerSecond ?? 0,
            timeRemaining: transferState.estimatedSecondsRemaining ?? 0,
          }
        : null,
    [
      transferState.bytesTransferred,
      transferState.estimatedSecondsRemaining,
      transferState.speedBytesPerSecond,
      transferState.totalBytes,
      transferState.transferId,
    ]
  );

  const cleanupProgress = transferState.cleanupProgress;

  const receivedFile = useMemo(
    () =>
      transferState.filename
        ? {
            name: transferState.filename,
            size: transferState.fileSize,
            blob: transferState.receivedBlob || undefined,
          }
        : null,
    [transferState.fileSize, transferState.filename, transferState.receivedBlob]
  );

  const transferId = transferState.transferId;
  const lastSenderPeerId = transferState.lastSenderPeerId;
  const lastSenderUserId = transferState.lastSenderUserId;
  const showCancelModal = transferState.showCancelModal;
  const showPasswordModal = transferState.showPasswordModal;
  const showShareFallback = transferState.showShareFallback;
  const isCompatibilityModeEnabled = transferState.isCompatibilityModeEnabled;
  const showCompatibilitySuggestion = transferState.showCompatibilitySuggestion;

  // Local state only for WebRTC connection references and transient UI helpers
  const [pendingOffer, setPendingOffer] = useState<PendingOffer | null>(null);
  const [preparedShareData, setPreparedShareData] = useState<ShareData | null>(null);

  // Dispatch callbacks to update the centralized store
  const setMyPeerId = useCallback(
    (id: string) => {
      dispatchTransfer({ type: "PEER_INIT_SUCCESS", myPeerId: id });
    },
    [dispatchTransfer]
  );

  const setError = useCallback(
    (err: string) => {
      if (err) {
        dispatchTransfer({ type: "TRANSFER_FAILED", error: err });
      }
    },
    [dispatchTransfer]
  );

  const setProgress = useCallback(
    (prog: TransferProgress | null) => {
      if (prog) {
        dispatchTransfer({
          type: "TRANSFER_PROGRESS",
          bytesTransferred: (prog.percentage / 100) * transferState.totalBytes,
          speed: prog.speed,
          remaining: prog.timeRemaining,
        });
      }
    },
    [dispatchTransfer, transferState.totalBytes]
  );

  const setCleanupProgress = useCallback(
    (val: { cleared: number; total: number } | null) => {
      if (val) {
        dispatchTransfer({ type: "CLEANUP_PROGRESS", cleared: val.cleared, total: val.total });
      } else {
        dispatchTransfer({ type: "CLEANUP_PROGRESS", cleared: 0, total: 0 });
      }
    },
    [dispatchTransfer]
  );

  const setReceivedFile = useCallback(
    (file: { name: string; size: number; blob?: Blob } | null) => {
      if (file) {
        dispatchTransfer({
          type: "TRANSFER_COMPLETE",
          receivedBlob: file.blob,
        });
        dispatchTransfer({
          type: "FILE_SELECTED",
          filename: file.name,
          fileSize: file.size,
          fileType: "",
        });
      } else {
        dispatchTransfer({ type: "RESET_SESSION" });
      }
    },
    [dispatchTransfer]
  );

  const setTransferId = useCallback(
    (id: string | null) => {
      if (id) {
        dispatchTransfer({
          type: "TRANSFER_START",
          totalBytes: transferState.totalBytes,
          transferId: id,
        });
      }
    },
    [dispatchTransfer, transferState.totalBytes]
  );

  const setLastSenderPeerId = useCallback(
    (peerId: string | null) => {
      dispatchTransfer({ type: "SET_LAST_SENDER", peerId, userId: transferState.lastSenderUserId });
    },
    [dispatchTransfer, transferState.lastSenderUserId]
  );

  const setLastSenderUserId = useCallback(
    (userId: string | null) => {
      dispatchTransfer({ type: "SET_LAST_SENDER", peerId: transferState.lastSenderPeerId, userId });
    },
    [dispatchTransfer, transferState.lastSenderPeerId]
  );

  const setShowCancelModal = useCallback(
    (visible: boolean) => {
      dispatchTransfer({ type: "DIALOG_TOGGLE", dialogName: "cancel", visible });
    },
    [dispatchTransfer]
  );

  const setShowPasswordModal = useCallback(
    (visible: boolean) => {
      dispatchTransfer({ type: "DIALOG_TOGGLE", dialogName: "password", visible });
    },
    [dispatchTransfer]
  );

  const setShowShareFallback = useCallback(
    (visible: boolean) => {
      dispatchTransfer({ type: "DIALOG_TOGGLE", dialogName: "shareFallback", visible });
    },
    [dispatchTransfer]
  );

  const setIsCompatibilityModeEnabled = useCallback(
    (enabled: boolean) => {
      dispatchTransfer({ type: "COMPATIBILITY_MODE_TOGGLED", enabled });
    },
    [dispatchTransfer]
  );

  const setShowCompatibilitySuggestion = useCallback(
    (shown: boolean) => {
      dispatchTransfer({ type: "COMPATIBILITY_SUGGESTION_SHOWN", shown });
    },
    [dispatchTransfer]
  );

  const peerManagerRef = useRef<PeerManager | null>(null);
  const initializingRef = useRef(false);
  const fileReceiverRef = useRef<FileReceiver | null>(null);
  const activeConnectionRef = useRef<DataConnection | null>(null);
  const statusRef = useRef(transferState.status);
  const presenceSessionIdRef = useRef(createPresenceSessionId());

  // Keep statusRef in sync for use in event handlers
  useEffect(() => {
    statusRef.current = transferState.status;
  }, [transferState.status]);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    markFlowEntered("receive");
    return () => {
      trackSetupDropoff("receive", "setup_exit", {
        status: statusRef.current,
        userId: user.id,
      });
      resetFlowTracking("receive");
    };
  }, [user?.id]);

  // Ref for onData callback to avoid stale closures
  const onDataRef = useRef(onData);
  useEffect(() => {
    onDataRef.current = onData;
  }, [onData]);

  const onLogRef = useRef(onLog);
  useEffect(() => {
    onLogRef.current = onLog;
  }, [onLog]);

  const addLog = useCallback((message: string) => {
    onLogRef.current?.(message);
  }, []);

  const readCompatibilityMode = useCallback(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("hl_compatibility_mode") === "true";
  }, []);

  const syncCompatibilityModeState = useCallback(() => {
    const enabled = readCompatibilityMode();
    setIsCompatibilityModeEnabled(enabled);
    return enabled;
  }, [readCompatibilityMode, setIsCompatibilityModeEnabled]);

  const isNetworkConstraintError = useCallback((message: string) => {
    const normalized = message.toLowerCase();
    return (
      normalized.includes("timed out") ||
      normalized.includes("timeout") ||
      normalized.includes("connection error") ||
      normalized.includes("peer disconnected") ||
      normalized.includes("connection closed") ||
      normalized.includes("firewall") ||
      normalized.includes("ice") ||
      normalized.includes("webrtc") ||
      normalized.includes("network")
    );
  }, []);

  const maybeSuggestCompatibilityMode = useCallback(
    (message: string) => {
      const enabled = syncCompatibilityModeState();
      if (enabled) {
        setShowCompatibilitySuggestion(false);
        return;
      }
      setShowCompatibilitySuggestion(isNetworkConstraintError(message));
    },
    [isNetworkConstraintError, setShowCompatibilitySuggestion, syncCompatibilityModeState]
  );

  const resolveSenderUserByPeerId = useCallback(
    async (peerId: string | null | undefined) => {
      if (!peerId) {
        return;
      }

      const presence = await resolvePeerPresenceByPeerId(peerId);
      if (presence?.user_id) {
        setLastSenderUserId(presence.user_id);
      }
    },
    [setLastSenderUserId]
  );

  const {
    request: requestWakeLock,
    release: releaseWakeLock,
    isLocked: isWakeLockActive,
  } = useWakeLock();
  const { vibrate } = useHaptics();

  const isReceiveTransferActive =
    transferState.status === "connecting" ||
    transferState.status === "offering" ||
    transferState.status === "transferring" ||
    transferState.status === "paused";

  const { showBackModal, confirmBackNavigation, cancelBackNavigation } = useTransferGuard(
    transferId || "",
    isReceiveTransferActive
  );

  // Notification permission & secure context check
  useEffect(() => {
    requestNotificationPermission();
    if (!isSecureContext() && window.location.hostname !== "localhost") {
      setError("Insecure Context: WebRTC is likely blocked. Please use HTTPS.");
    }
  }, [setError]);

  useEffect(() => {
    syncCompatibilityModeState();
  }, [syncCompatibilityModeState]);

  // Title updates, notifications, wake lock
  useEffect(() => {
    if (transferState.status === "transferring" && progress) {
      document.title = `${progress.percentage.toFixed(0)}% - Downloading...`;
    } else if (transferState.status === "complete") {
      document.title = "File Received - HyperLink";
    } else {
      document.title = "HyperLink - Secure P2P";
    }

    if (transferState.status === "complete") {
      notifyTransferComplete("received", receivedFile?.name || "File");
    }

    if (
      transferState.status === "connecting" ||
      transferState.status === "transferring" ||
      transferState.status === "offering"
    ) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }
  }, [transferState.status, progress, receivedFile, requestWakeLock, releaseWakeLock]);

  const resetReceive = useCallback(() => {
    dispatchTransfer({ type: "RESET" });
    setProgress(null);
    setReceivedFile(null);
    setTransferId(null);
    setPendingOffer(null);
    setLastSenderPeerId(null);
    setLastSenderUserId(null);
    setCleanupProgress(null);
    setShowCompatibilitySuggestion(false);
    fileReceiverRef.current = null;
  }, [
    dispatchTransfer,
    setCleanupProgress,
    setLastSenderPeerId,
    setLastSenderUserId,
    setProgress,
    setReceivedFile,
    setShowCompatibilitySuggestion,
    setTransferId,
  ]);

  // Peer initialization
  const checkAuthAndInitPeer = useCallback(
    async (isMountedCheck: () => boolean) => {
      logger.debug(
        {
          hasPeerManager: !!peerManagerRef.current,
          isInitializing: initializingRef.current,
        },
        "[RECEIVE] checkAuthAndInitPeer called"
      );

      if (peerManagerRef.current) {
        const peerId = peerManagerRef.current.getPeerId();
        logger.debug({ peerId }, "[RECEIVE] Peer already exists");
        if (peerId) {
          setMyPeerId(peerId);
        }
        return;
      }

      if (initializingRef.current) {
        logger.debug("[RECEIVE] Already initializing, skipping");
        return;
      }

      logger.debug("[RECEIVE] Starting initialization...");
      initializingRef.current = true;
      try {
        if (!user) {
          logger.debug("[RECEIVE] No user yet, waiting...");
          initializingRef.current = false;
          return;
        }
        logger.debug({ userId: user.id }, "[RECEIVE] User authenticated");

        const iceServers = await getIceServers();
        // Compatibility mode is opt-in; default keeps direct+relay candidate policy.
        const forceRelay = localStorage.getItem("hl_compatibility_mode") === "true";
        const config = await getPeerConfigAsync(iceServers, forceRelay);
        config.onLog = addLog;

        logger.debug({ config, forceRelay }, "[RECEIVE] Creating PeerManager");
        peerManagerRef.current = new PeerManager(config);

        // Listen for firewall blocked events
        peerManagerRef.current.on("firewall-blocked", () => {
          const suggestionMessage =
            "Network restrictions detected. Enable Compatibility Mode and retry.";
          setError(suggestionMessage);
          addLog(`[WARN] ${suggestionMessage}`);
          maybeSuggestCompatibilityMode(suggestionMessage);
          toast.error("Firewall Blocked", {
            description:
              "Your network is preventing a direct connection. Try enabling 'Compatibility Mode' in Settings.",
            duration: 10000,
          });
        });

        logger.debug("[RECEIVE] Initializing PeerManager...");
        // Fetch Supabase JWT for signaling authentication
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const token = session?.access_token;

        // Generate a stable, user-linked Peer ID
        const stablePeerId = PeerManager.getRandomId(`hl-${user.id.slice(0, 8)}`);

        // Add timeout wrapper for initialization
        const INIT_TIMEOUT = 45000; // 45 seconds (increased for slower browsers/networks)
        const initPromise = peerManagerRef.current.initialize(stablePeerId, token);
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("PeerManager initialization timed out")), INIT_TIMEOUT);
        });

        const id = await Promise.race([initPromise, timeoutPromise]);

        if (!isMountedCheck()) {
          logger.debug("[RECEIVE] Component unmounted during peer initialization");
          return;
        }

        logger.debug({ id }, "[RECEIVE] PeerManager initialized");
        setMyPeerId(id);

        // Publish initial receive presence state for user-based peer resolution.
        updateUserPresence(user.id, {
          active_peer_id: id,
          presence_mode: "receive",
          presence_session_id: presenceSessionIdRef.current,
        }).catch((err) => {
          logger.error({ err }, "[RECEIVE] Failed to publish receive presence");
        });

        logger.debug("[RECEIVE] Listening for incoming connections...");

        // Reconnection event listeners
        peerManagerRef.current.on("reconnecting", (data: unknown) => {
          const info = data as { attempt: number; maxAttempts: number };
          toast.warning(`Reconnecting to server... (${info.attempt}/${info.maxAttempts})`, {
            id: "reconnect",
          });
        });
        peerManagerRef.current.on("reconnected", () => {
          toast.success("Reconnected to server", { id: "reconnect" });
        });
        peerManagerRef.current.on("reconnect-failed", () => {
          toast.error("Failed to reconnect to server. Please refresh the page.", {
            id: "reconnect",
          });
        });

        peerManagerRef.current.on("incoming-connection", async (rawConnection: unknown) => {
          const connection = rawConnection as DataConnection;
          const currentStatus = statusRef.current;
          const isBusy =
            currentStatus === "connecting" ||
            currentStatus === "offering" ||
            currentStatus === "transferring" ||
            currentStatus === "paused";

          if (isBusy) {
            connection.on("open", () => {
              connection.send({
                type: "receiver-busy",
                transferId: "",
                payload: null,
                timestamp: Date.now(),
              });
              setTimeout(() => connection.close(), 100);
            });
            return;
          }

          activeConnectionRef.current = connection;
          fileReceiverRef.current = null;
          dispatchTransfer({ type: "CONNECT" });
          setError("");
          setProgress(null);
          logger.debug({ peerId: connection.peer }, "[useReceiveTransfer] Active connection set");
          onLog?.("[SYS] Peer connected");
          logger.debug("[CONNECTION] Incoming peer connection detected");

          const OFFER_WAIT_TIMEOUT_MS = 25000;
          let offerReceived = false;
          const offerWaitTimeout = setTimeout(() => {
            if (offerReceived) return;
            if (activeConnectionRef.current !== connection) return;

            const timeoutMessage = "Timed out waiting for sender file offer. Ask sender to retry.";
            setError(timeoutMessage);
            onLog?.(`[ERR] ${timeoutMessage}`);
            maybeSuggestCompatibilityMode(timeoutMessage);
            dispatchTransfer({ type: "FAIL", error: timeoutMessage });
            try {
              connection.close();
            } catch {
              // No-op: safe to ignore if already closed
            }
            activeConnectionRef.current = null;
          }, OFFER_WAIT_TIMEOUT_MS);

          const clearOfferWaitTimeout = () => {
            clearTimeout(offerWaitTimeout);
          };

          connection.on("open", () => {
            if (activeConnectionRef.current !== connection) return;
            setLastSenderPeerId(connection.peer || null);
            void resolveSenderUserByPeerId(connection.peer);
            setShowCompatibilitySuggestion(false);
            onLog?.("[NET] Data channel opened with sender");
          });

          connection.on("close", () => {
            clearOfferWaitTimeout();
            if (activeConnectionRef.current !== connection) return;
            logger.debug("[CONNECTION] Peer connection closed");

            if (statusRef.current === "complete") {
              activeConnectionRef.current = null;
              return;
            }

            // Show error instead of resetting
            setError("Peer disconnected");
            onLog?.("[ERR] Peer disconnected");
            maybeSuggestCompatibilityMode("Peer disconnected");
            dispatchTransfer({
              type: "FAIL",
              error: "Peer disconnected",
            });
            activeConnectionRef.current = null;
          });

          connection.on("error", (err: unknown) => {
            clearOfferWaitTimeout();
            if (activeConnectionRef.current !== connection) return;
            logger.error({ err }, "[RECEIVE PAGE] Connection ERROR");
            const connectionError = `Connection error: ${err}`;
            setError(connectionError);
            maybeSuggestCompatibilityMode(connectionError);
            dispatchTransfer({
              type: "FAIL",
              error: connectionError,
            });
          });

          connection.on("data", async (data: unknown) => {
            if (activeConnectionRef.current !== connection) return;
            onDataRef.current?.(data); // Forward chat messages

            const message = validatePeerMessage(data);
            if (!message) return;

            if (message.type === "file-offer") {
              offerReceived = true;
              clearOfferWaitTimeout();
              logger.debug(
                { payload: message.payload },
                "[useReceiveTransfer] Received file-offer"
              );
              onLog?.("[SYS] File offer received");
              logger.debug({ message }, "[RECEIVE] 🎯 FILE-OFFER received");
              setShowCancelModal(false);

              const transferData = message.payload as FileOfferPayload;
              const offerData: PendingOffer = {
                filename: transferData.filename,
                fileSize: transferData.fileSize,
                fileType: transferData.fileType,
                connection,
                message: message as PeerMessage<FileOfferPayload>,
                dbTransferId: transferData.dbTransferId,
              };
              setLastSenderPeerId(connection.peer || null);
              void resolveSenderUserByPeerId(connection.peer);
              setPendingOffer(offerData);
              setReceivedFile({
                name: transferData.filename,
                size: transferData.fileSize,
              });

              dispatchTransfer({ type: "OFFER" });
            } else if (message.type === "chunk" || message.type === "chunk-probe") {
              if (fileReceiverRef.current) {
                await fileReceiverRef.current.handleChunk(message as PeerMessage<ChunkPayload>);
              }
            } else if (
              message.type === "transfer-complete" ||
              message.type === "transfer-commit" ||
              message.type === "transfer-cancel" ||
              message.type === "transfer-pause" ||
              message.type === "transfer-resume"
            ) {
              if (message.type === "transfer-cancel" && !fileReceiverRef.current) {
                setPendingOffer(null);
                setReceivedFile(null);
                trackCancelReason("receive", "sender_cancelled_offer", statusRef.current);
                dispatchTransfer({ type: "CANCEL" });
                return;
              }
              if (fileReceiverRef.current) {
                fileReceiverRef.current.handleControlMessage(message);

                // Update UI state based on control message
                if (message.type === "transfer-cancel") {
                  dispatchTransfer({ type: "CANCEL" });
                  setReceivedFile(null);
                } else if (message.type === "transfer-pause") {
                  dispatchTransfer({ type: "PAUSE", pausedBy: "remote" });
                } else if (message.type === "transfer-resume") {
                  dispatchTransfer({ type: "RESUME" });
                }
              }
            } else if (message.type === "transfer-error") {
              const remoteMessage =
                typeof (message.payload as { message?: unknown })?.message === "string"
                  ? (message.payload as { message: string }).message
                  : "Receiver reported a transfer error.";
              setError(remoteMessage);
              onLog?.(`[ERR] ${remoteMessage}`);
              dispatchTransfer({ type: "FAIL", error: remoteMessage });
            }
          });
        });
      } catch (err: unknown) {
        logger.error({ err }, "[RECEIVE] Initialization failed:");
        if (isMountedCheck()) {
          const errMsg = err instanceof Error ? err.message : String(err);
          const initError = `Failed to initialize: ${errMsg}`;
          setError(initError);
          maybeSuggestCompatibilityMode(initError);
        }
      } finally {
        initializingRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [addLog, maybeSuggestCompatibilityMode, setError, setMyPeerId, user]
  );

  useEffect(() => {
    if (!user?.id || !myPeerId) {
      return;
    }

    const presenceMode: PeerPresenceMode = isReceiveTransferActive ? "busy" : "receive";
    const publishPresence = () => {
      updateUserPresence(user.id, {
        active_peer_id: myPeerId,
        presence_mode: presenceMode,
        presence_session_id: presenceSessionIdRef.current,
      }).catch((err) => {
        logger.warn({ err, mode: presenceMode }, "[RECEIVE] Failed to heartbeat receive presence");
      });
    };

    publishPresence();
    const intervalId = window.setInterval(publishPresence, 12_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isReceiveTransferActive, myPeerId, user?.id]);

  // Initialization effect
  useEffect(() => {
    const sessionId = presenceSessionIdRef.current;
    let isMounted = true;
    checkAuthAndInitPeer(() => isMounted);
    return () => {
      isMounted = false;
      initializingRef.current = false;
      void clearOwnPresenceIfSessionMatches(sessionId);
      if (peerManagerRef.current) {
        peerManagerRef.current.destroy();
        peerManagerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkAuthAndInitPeer]);

  async function startTransferSequence(pw?: string, writableStream?: any, fileHandle?: any) {
    if (!pendingOffer) return;

    const { connection, message, dbTransferId: senderDbId } = pendingOffer;

    logger.debug("[RECEIVE PAGE] Creating FileReceiver...");
    const receiver = new FileReceiver();
    receiver.setOnLog(addLog);
    fileReceiverRef.current = receiver;
    receiver.setConnection(connection);
    if (writableStream) {
      receiver.setWritableStream(writableStream, fileHandle);
    }
    if (senderDbId) {
      receiver.setStorageId(senderDbId);
    }
    logger.debug("[RECEIVE PAGE] FileReceiver created and assigned to ref");

    let dbTransferId: string | null = null;

    receiver.onProgress((progressData) => {
      setProgress(progressData);
      dispatchTransfer({
        type: "PROGRESS",
        bytesTransferred: progressData.bytesTransferred,
        speed: progressData.speed,
        remaining: progressData.timeRemaining,
        chunkSize: progressData.chunkSize,
        windowSize: progressData.windowSize,
      });
    });

    receiver.onCleanup((cleared, total) => {
      setCleanupProgress({ cleared, total });
    });

    receiver.onComplete(async (blob) => {
      setReceivedFile({
        name: pendingOffer.filename,
        size: pendingOffer.fileSize,
        blob,
      });

      // Pre-prepare share data (only for non-streaming transfers where blob is available)
      if (blob) {
        try {
          const type = getMimeType(pendingOffer.filename);
          const nameParts = pendingOffer.filename.split(".");
          const extension = nameParts.length > 1 ? nameParts.pop() : "";
          const baseName = nameParts.join(".").replace(/[^a-z0-9]/gi, "_");
          const cleanName = extension ? `${baseName}.${extension}` : baseName;

          const fileToShow = new File([blob], cleanName, {
            type,
            lastModified: Date.now(),
          });

          setPreparedShareData({
            files: [fileToShow],
            title: cleanName,
          });
        } catch (e) {
          logger.error({ e }, "Failed to pre-prepare share data:");
        }
      }

      dispatchTransfer({ type: "COMPLETE" });
      trackFirstSuccessIfNeeded("receive", user?.id, {
        fileSize: pendingOffer.fileSize,
        encrypted: pendingOffer.message.payload.isEncrypted,
        compatibilityMode: isCompatibilityModeEnabled,
      });
      vibrate("success");
      playSuccessSound();
      notifyTransferComplete("received", pendingOffer.filename);
      if (dbTransferId) await updateTransferStatus(dbTransferId, "complete");

      if ("setAppBadge" in navigator) {
        navigator
          .setAppBadge(1)
          .catch((err: unknown) => logger.error({ err }, "[RECEIVE] setAppBadge failed:"));
      }
      onLog?.("[SYS] Transfer complete");
    });

    receiver.onCancel(async () => {
      dispatchTransfer({ type: "CANCEL" });
      trackCancelReason("receive", "sender_cancelled_transfer", statusRef.current);
      logger.debug("[CANCEL] Transfer cancelled by sender");
      onLog?.("[SYS] Transfer cancelled by peer");
      vibrate("error");
      playErrorSound();
      if (dbTransferId) await updateTransferStatus(dbTransferId, "cancelled");
    });

    receiver.onPauseChange((paused) => {
      if (paused) {
        dispatchTransfer({ type: "PAUSE", pausedBy: "remote" });
        logger.debug("[PAUSE] Transfer paused by sender");
      } else {
        dispatchTransfer({ type: "RESUME" });
        logger.debug("[RESUME] Transfer resumed by sender");
      }
    });

    receiver.onError((recvError) => {
      const msg = typeof recvError === "string" ? recvError : recvError.message;
      if (recvError === "DECRYPTION_FAILED") {
        setError("Incorrect password. The transfer was cancelled.");
        onLog?.("[ERR] Decryption failed. Incorrect password.");
        dispatchTransfer({
          type: "FAIL",
          error: "Incorrect password. The transfer was cancelled.",
        });
      } else {
        setError(`Transfer error: ${msg}`);
        onLog?.(`[ERR] ${msg}`);
        dispatchTransfer({
          type: "FAIL",
          error: `Transfer error: ${msg}`,
        });
      }
    });

    logger.debug("[RECEIVE PAGE] Calling handleOffer on receiver...");
    await receiver.handleOffer(message);

    if (pw) {
      logger.debug("[RECEIVE PAGE] Processing password...");
      try {
        await receiver.processPassword(pw);
      } catch (e) {
        logger.error({ e }, "[RECEIVE PAGE] Key derivation failed");
        setError("Failed to verify password. Please try again.");
        dispatchTransfer({
          type: "FAIL",
          error: "Failed to verify password",
        });
        fileReceiverRef.current = null;
        return;
      }
    }

    logger.debug("[RECEIVE PAGE] Receiver setup complete, ready for chunks");

    dispatchTransfer({
      type: "START_TRANSFER",
      totalBytes: pendingOffer.fileSize,
    });
    setPendingOffer(null);

    // If we have existing chunks from a prior crash, tell sender to skip ahead
    fileReceiverRef.current?.sendResumeFrom();

    if (senderDbId) {
      const claimed = await claimTransferAsReceiver(senderDbId);
      if (claimed) {
        dbTransferId = claimed.id;
        setTransferId(claimed.id);
        await updateTransferStatus(claimed.id, "transferring");
      }
    }

    // Give the receiver a moment to fully initialize before sending acceptance
    await new Promise((resolve) => setTimeout(resolve, 100));
    logger.debug("[RECEIVE PAGE] Sending file-accept message to sender...");

    const acceptMessage: PeerMessage = {
      type: "file-accept",
      transferId: message.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    connection.send(acceptMessage);
    logger.debug("[RECEIVE PAGE] file-accept message sent");
  }

  async function handleAcceptOffer() {
    logger.debug("[useReceiveTransfer] handleAcceptOffer triggered");
    if (!pendingOffer) {
      logger.warn("[useReceiveTransfer] handleAcceptOffer called but no pendingOffer!");
      return;
    }

    markFlowAttempted("receive");

    if (pendingOffer.message.payload.isEncrypted && !pendingOffer.password) {
      logger.debug("[RECEIVE PAGE] File is encrypted, prompting for password...");
      setShowPasswordModal(true);
      return;
    }

    // Direct-to-Disk (Streaming)
    const STREAMING_THRESHOLD = 100 * 1024 * 1024; // 100MB
    let writableStream: any = undefined;

    logger.debug(
      {
        fileSize: pendingOffer.fileSize,
        threshold: STREAMING_THRESHOLD,
        hasPicker: "showSaveFilePicker" in window,
        isSecure: isSecureContext(),
      },
      "[RECEIVE] Direct-to-Disk trigger check"
    );

    if (pendingOffer.fileSize > STREAMING_THRESHOLD) {
      if (!("showSaveFilePicker" in window)) {
        addLog(
          "⚠️ Browser lacks Direct-to-Disk support. Falling back to IndexedDB (Warning: Large files may be slow)."
        );
      } else {
        addLog(
          `[SYS] Direct-to-Disk criteria: ${pendingOffer.fileSize > STREAMING_THRESHOLD ? "MET" : "NOT MET"} (Size: ${Math.round(pendingOffer.fileSize / 1024 / 1024)}MB)`
        );
      }
    }

    if (pendingOffer.fileSize > STREAMING_THRESHOLD && "showSaveFilePicker" in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: pendingOffer.filename,
        });
        const stream = await handle.createWritable();
        addLog("✓ File stream initialized (Direct-to-Disk)");
        startTransferSequence(pendingOffer.password, stream, handle);
        return;
      } catch (err) {
        logger.warn({ err }, "[RECEIVE] File picker failed or cancelled");
        if ((err as Error).name === "AbortError") {
          return;
        }
        addLog("[WARN] File picker unavailable. Falling back to IndexedDB.");
      }
    }

    startTransferSequence(pendingOffer.password, writableStream);
  }

  async function handlePasswordSubmit(pw: string) {
    if (!pendingOffer) return;
    setPendingOffer({ ...pendingOffer, password: pw });
    setShowPasswordModal(false);

    const STREAMING_THRESHOLD = 100 * 1024 * 1024; // 100MB
    let writableStream: any = undefined;

    if (pendingOffer.fileSize > STREAMING_THRESHOLD && "showSaveFilePicker" in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: pendingOffer.filename,
        });
        const stream = await handle.createWritable();
        addLog("✓ File stream initialized (Direct-to-Disk)");
        startTransferSequence(pw, stream, handle);
        return;
      } catch (err) {
        logger.warn({ err }, "[RECEIVE] File picker failed or cancelled");
        if ((err as Error).name === "AbortError") return;
      }
    }

    startTransferSequence(pw, writableStream);
  }

  function handleRejectOffer() {
    if (!pendingOffer) return;

    const { connection, message, dbTransferId: senderDbId } = pendingOffer;

    trackCancelReason("receive", "receiver_rejected_offer", statusRef.current);

    const rejectMessage: PeerMessage = {
      type: "file-reject",
      transferId: message.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    connection.send(rejectMessage);

    if (senderDbId) {
      updateTransferStatus(senderDbId, "cancelled");
    }

    setPendingOffer(null);
    setReceivedFile(null);
  }

  function handleDownload() {
    if (!receivedFile || !receivedFile.blob) return;

    const url = URL.createObjectURL(receivedFile.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = receivedFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleShare() {
    if (!preparedShareData) {
      toast.error("Share data not ready.");
      return;
    }

    try {
      await navigator.share(preparedShareData);
      logger.debug("✓ Share successful");
    } catch (err) {
      const shareError = err as Error;
      if (shareError.name === "AbortError") return;

      logger.error({ shareError }, "[Share] Failed:");
      logger.error(`✗ Share Error: ${shareError.name}`);

      setShowShareFallback(true);
      toast.info("System blocked the file share. Tap the 'Share Link' button that just appeared.");
    }
  }

  async function handleTextShareFallback() {
    if (!receivedFile) return;
    try {
      await navigator.share({
        title: receivedFile.name,
        text: `HyperLink: Receive file at ${window.location.origin}`,
        url: window.location.origin,
      });
      logger.debug("✓ Shared text fallback");
      setShowShareFallback(false);
    } catch (err) {
      logger.error(`✗ Fallback failed: ${(err as Error).name}`);
      toast.error("Sharing failed. Try downloading directly.");
    }
  }

  function handleCancelClick() {
    setShowCancelModal(true);
  }

  async function confirmCancel() {
    setShowCancelModal(false);
    if (fileReceiverRef.current) {
      await fileReceiverRef.current.cancel();
    }

    trackCancelReason("receive", "receiver_manual_cancel", statusRef.current);
    dispatchTransfer({ type: "CANCEL" });
    if (transferId) {
      await updateTransferStatus(transferId, "cancelled");
    }
  }

  async function handlePauseResume() {
    if (!fileReceiverRef.current) return;
    if (transferState.status === "paused") {
      if (transferState.pausedBy === "remote") return;
      await fileReceiverRef.current.resume();
      dispatchTransfer({ type: "RESUME" });
    } else {
      await fileReceiverRef.current.pause();
      dispatchTransfer({ type: "PAUSE", pausedBy: "local" });
    }
  }

  function copyPeerId() {
    if (myPeerId) {
      navigator.clipboard.writeText(myPeerId);
      toast.success("Receiver code copied");
    }
  }

  const handleEnableCompatibilityMode = useCallback(async () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("hl_compatibility_mode", "true");
    }

    trackRetryPathway("receive", "compatibility", statusRef.current);
    setIsCompatibilityModeEnabled(true);
    setShowCompatibilitySuggestion(false);

    addLog("[SYS] Compatibility Mode enabled. Reconnecting with relay support...");
    toast.success("Compatibility Mode enabled. Waiting for sender...");

    resetReceive();

    if (activeConnectionRef.current) {
      try {
        activeConnectionRef.current.close();
      } catch {
        // No-op: connection may already be closed
      }
      activeConnectionRef.current = null;
    }

    if (peerManagerRef.current) {
      peerManagerRef.current.destroy();
      peerManagerRef.current = null;
    }

    initializingRef.current = false;
    setMyPeerId("");

    await checkAuthAndInitPeer(() => true);
  }, [
    addLog,
    checkAuthAndInitPeer,
    resetReceive,
    setIsCompatibilityModeEnabled,
    setMyPeerId,
    setShowCompatibilitySuggestion,
  ]);

  const retryReceive = useCallback(async () => {
    trackRetryPathway("receive", "normal", statusRef.current);
    addLog("[SYS] Retrying receive session...");

    if (fileReceiverRef.current) {
      try {
        await fileReceiverRef.current.cancel();
      } catch {
        // No-op: receiver may already be closed
      }
      fileReceiverRef.current = null;
    }

    if (activeConnectionRef.current) {
      try {
        activeConnectionRef.current.close();
      } catch {
        // No-op: connection may already be closed
      }
      activeConnectionRef.current = null;
    }

    resetReceive();

    const existingPeerId = peerManagerRef.current?.getPeerId();
    if (existingPeerId) {
      setMyPeerId(existingPeerId);
      return;
    }

    initializingRef.current = false;
    await checkAuthAndInitPeer(() => true);
  }, [addLog, checkAuthAndInitPeer, resetReceive, setMyPeerId]);

  return {
    // State
    transferState,
    myPeerId,
    error,
    progress,
    receivedFile,
    transferId,
    pendingOffer,
    lastSenderPeerId,
    lastSenderUserId,
    cleanupProgress,
    isReceiveTransferActive,
    isWakeLockActive,

    // Modal states
    showPasswordModal,
    setShowPasswordModal,
    showCancelModal,
    setShowCancelModal,
    showBackModal,
    confirmBackNavigation,
    cancelBackNavigation,

    // Share state
    preparedShareData,
    showShareFallback,
    isCompatibilityModeEnabled,
    showCompatibilitySuggestion,

    // Refs (for diagnostics / chat)
    peerManagerRef,
    activeConnectionRef,

    // Handlers
    handleAcceptOffer,
    handleRejectOffer,
    handlePasswordSubmit,
    handleDownload,
    handleShare,
    handleTextShareFallback,
    handlePauseResume,
    handleCancelClick,
    confirmCancel,
    resetReceive,
    retryReceive,
    copyPeerId,
    handleEnableCompatibilityMode,
  };
}
