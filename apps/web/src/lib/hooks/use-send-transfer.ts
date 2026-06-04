import { useState, useRef, useEffect, useCallback } from "react";
import { PeerManager } from "@/lib/webrtc/peer-manager";
import { createPresenceSessionId } from "@/lib/utils/session-id";
import { FileSender } from "@/lib/transfer/sender";
import type { DataConnection } from "peerjs";
import { getIceServers, getPeerConfigAsync } from "@/lib/config/webrtc";
import { validatePeerMessage } from "@/lib/utils/peer-message-validator";
import { createTransfer, updateTransferStatus } from "@/lib/services/transfer-service";
import { useWakeLock } from "@/lib/hooks/use-wake-lock";
import { useHaptics } from "@/lib/hooks/use-haptics";
import { useTransferGuard } from "@/lib/hooks/use-transfer-guard";
import { useTransferState } from "@/lib/hooks/use-transfer-state";
import {
  requestNotificationPermission,
  notifyTransferComplete,
  playErrorSound,
  playSuccessSound,
  playConnectionSound,
  isSecureContext,
} from "@/lib/utils/notification";
import { logger } from "@repo/utils";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import {
  clearOwnPresenceIfSessionMatches,
  isPeerPresenceFresh,
  resolvePeerPresenceByPeerId,
  resolvePeerPresenceByUserId,
  updateUserPresence,
  type PeerPresence,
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

interface UseSendTransferOptions {
  user: { id: string } | null;
  file: File | null;
  receiverPeerId: string;
  targetUserId?: string | null;
  password: string;
  onData?: (data: unknown) => void;
  onLog?: (message: string) => void;
  onReset?: () => void;
  onPeerIdResolved?: (peerId: string) => void;
}

function normalizeReceiverPeerId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  // Accept raw IDs and shared transfer links like /send?peerId=<id>
  if (trimmed.includes("peerId=")) {
    try {
      const url = new URL(trimmed);
      return (url.searchParams.get("peerId") || "").trim();
    } catch {
      // Handle partial links without protocol
      const match = trimmed.match(/[?&]peerId=([^&]+)/i);
      if (match?.[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    }
  }

  return trimmed;
}

export function useSendTransfer({
  user,
  file,
  receiverPeerId,
  targetUserId,
  password,
  onData,
  onLog,
  onReset,
  onPeerIdResolved,
}: UseSendTransferOptions) {
  const {
    state: transferState,
    dispatch: dispatchTransfer,
    isActive: isTransferActive,
    isPaused,
  } = useTransferState();

  // Project canonical properties from the centralized store via transferState
  const error = transferState.error || "";
  const transferId = transferState.transferId;
  const isPeerReady = transferState.isPeerReady;
  const myPeerId = transferState.myPeerId;
  const showCancelModal = transferState.showCancelModal;
  const isCompatibilityModeEnabled = transferState.isCompatibilityModeEnabled;
  const showCompatibilitySuggestion = transferState.showCompatibilitySuggestion;
  const resolvedTargetUserId = transferState.resolvedTargetUserId;

  // Private hook flow control flags (transient, non-visual/non-sync)
  const [pendingCompatibilityRetry, setPendingCompatibilityRetry] = useState(false);
  const [pendingManualRetry, setPendingManualRetry] = useState(false);

  // Dispatch aliases/wrappers for set-states to flow actions to store
  const setError = useCallback(
    (val: string) => {
      if (val) {
        dispatchTransfer({ type: "TRANSFER_FAILED", error: val });
      }
    },
    [dispatchTransfer]
  );

  const setTransferId = useCallback(
    (val: string | null) => {
      if (val) {
        dispatchTransfer({
          type: "TRANSFER_START",
          totalBytes: transferState.totalBytes,
          transferId: val,
        });
      }
    },
    [dispatchTransfer, transferState.totalBytes]
  );

  const setIsPeerReady = useCallback(
    (val: boolean) => {
      if (val) {
        dispatchTransfer({ type: "PEER_INIT_SUCCESS", myPeerId: transferState.myPeerId });
      } else {
        dispatchTransfer({
          type: "PEER_INIT_FAILURE",
          error: transferState.error || "Peer initialization failed",
        });
      }
    },
    [dispatchTransfer, transferState.myPeerId, transferState.error]
  );

  const setMyPeerId = useCallback(
    (id: string) => {
      dispatchTransfer({ type: "PEER_INIT_SUCCESS", myPeerId: id });
    },
    [dispatchTransfer]
  );

  const setShowCancelModal = useCallback(
    (visible: boolean) => {
      dispatchTransfer({ type: "DIALOG_TOGGLE", dialogName: "cancel", visible });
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

  const setResolvedTargetUserId = useCallback(
    (userId: string | null) => {
      dispatchTransfer({ type: "SET_RESOLVED_TARGET_USER", userId });
    },
    [dispatchTransfer]
  );

  const peerManagerRef = useRef<PeerManager | null>(null);
  const initializingRef = useRef(false);
  const fileSenderRef = useRef<FileSender | null>(null);
  const connectionRef = useRef<DataConnection | null>(null);
  const connectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transferStatusRef = useRef(transferState.status);
  const presenceSessionIdRef = useRef(createPresenceSessionId());
  const observedTargetPeerIdRef = useRef("");
  const isResettingRef = useRef(false);

  // Use refs for callback props to avoid stale closures in event handlers
  const onDataRef = useRef(onData);
  const onLogRef = useRef(onLog);
  const onResetRef = useRef(onReset);
  const onPeerIdResolvedRef = useRef(onPeerIdResolved);
  useEffect(() => {
    onDataRef.current = onData;
  }, [onData]);
  useEffect(() => {
    onLogRef.current = onLog;
  }, [onLog]);
  useEffect(() => {
    onResetRef.current = onReset;
  }, [onReset]);
  useEffect(() => {
    onPeerIdResolvedRef.current = onPeerIdResolved;
  }, [onPeerIdResolved]);

  useEffect(() => {
    setResolvedTargetUserId(targetUserId || null);
    observedTargetPeerIdRef.current = "";
  }, [setResolvedTargetUserId, targetUserId]);

  useEffect(() => {
    transferStatusRef.current = transferState.status;
  }, [transferState.status]);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    markFlowEntered("send");
    return () => {
      trackSetupDropoff("send", "setup_exit", {
        status: transferStatusRef.current,
        userId: user.id,
      });
      resetFlowTracking("send");
    };
  }, [user?.id]);

  const {
    request: requestWakeLock,
    release: releaseWakeLock,
    isLocked: isWakeLockActive,
  } = useWakeLock();
  const { vibrate } = useHaptics();

  const { showBackModal, confirmBackNavigation, cancelBackNavigation } = useTransferGuard(
    transferId,
    isTransferActive
  );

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

  const resolveFreshTargetPeer = useCallback(
    async (
      fallbackPeerId: string
    ): Promise<{
      peerId: string;
      userId: string | null;
      presence: PeerPresence | null;
    }> => {
      const durableUserId = (targetUserId || resolvedTargetUserId || "").trim();
      let candidateUserId = durableUserId;

      if (!candidateUserId && fallbackPeerId) {
        const mappedPresence = await resolvePeerPresenceByPeerId(fallbackPeerId);
        if (mappedPresence?.user_id) {
          candidateUserId = mappedPresence.user_id;
          setResolvedTargetUserId(mappedPresence.user_id);
        }
      }

      if (!candidateUserId) {
        return {
          peerId: fallbackPeerId,
          userId: null,
          presence: null,
        };
      }

      const presence = await resolvePeerPresenceByUserId(candidateUserId);
      if (!presence || !isPeerPresenceFresh(presence) || !presence.active_peer_id) {
        return {
          peerId: durableUserId ? "" : fallbackPeerId,
          userId: candidateUserId,
          presence,
        };
      }

      if (presence.active_peer_id !== fallbackPeerId) {
        onPeerIdResolvedRef.current?.(presence.active_peer_id);
        addLog("[SYS] Receiver code refreshed from latest user presence.");
      }

      return {
        peerId: presence.active_peer_id,
        userId: candidateUserId,
        presence,
      };
    },
    [addLog, resolvedTargetUserId, setResolvedTargetUserId, targetUserId]
  );

  // Notification permission & secure context check on mount
  useEffect(() => {
    requestNotificationPermission();
    if (!isSecureContext() && window.location.hostname !== "localhost") {
      setError("Insecure Context: WebRTC is likely blocked. Please use HTTPS.");
    }
  }, [setError]);

  useEffect(() => {
    syncCompatibilityModeState();
  }, [syncCompatibilityModeState]);

  useEffect(() => {
    const durableUserId = (targetUserId || resolvedTargetUserId || "").trim();
    if (!durableUserId) {
      return;
    }

    let isCancelled = false;
    const pollPresence = async () => {
      try {
        const presence = await resolvePeerPresenceByUserId(durableUserId);
        if (!presence || !isPeerPresenceFresh(presence) || !presence.active_peer_id) {
          return;
        }

        const latestPeerId = presence.active_peer_id.trim();
        if (!latestPeerId) {
          return;
        }

        const previousObservedPeerId = observedTargetPeerIdRef.current;
        if (!previousObservedPeerId) {
          observedTargetPeerIdRef.current = latestPeerId;
          onPeerIdResolvedRef.current?.(latestPeerId);
          return;
        }

        if (previousObservedPeerId !== latestPeerId) {
          observedTargetPeerIdRef.current = latestPeerId;
          onPeerIdResolvedRef.current?.(latestPeerId);
          addLog("[SYS] Receiver updated their code. Route switched to latest session.");
          toast.warning("Receiver code changed. Routing updated automatically.");
        }
      } catch (err) {
        if (!isCancelled) {
          logger.debug({ err }, "[SEND] Presence route heartbeat failed");
        }
      }
    };

    void pollPresence();
    const intervalId = window.setInterval(() => {
      void pollPresence();
    }, 10_000);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
    };
  }, [addLog, resolvedTargetUserId, targetUserId]);

  // Title updates, notifications, wake lock
  useEffect(() => {
    if (transferState.status === "transferring" && transferState.totalBytes > 0) {
      const percentage = (transferState.bytesTransferred / transferState.totalBytes) * 100;
      document.title = `${percentage.toFixed(0)}% - Sending...`;
    } else if (transferState.status === "complete") {
      document.title = "File Sent - HyperLink";
    } else {
      document.title = "HyperLink - Secure P2P";
    }

    if (transferState.status === "complete") {
      notifyTransferComplete("sent", file?.name || "File");
    }

    if (
      transferState.status === "connecting" ||
      transferState.status === "transferring" ||
      transferState.status === "awaiting_acceptance"
    ) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }
  }, [
    transferState.status,
    transferState.bytesTransferred,
    transferState.totalBytes,
    file,
    requestWakeLock,
    releaseWakeLock,
  ]);

  // Peer initialization
  const checkAuthAndInitPeer = useCallback(async () => {
    if (initializingRef.current || peerManagerRef.current) return;
    initializingRef.current = true;
    try {
      if (!user) {
        logger.debug("[SEND] No user yet, waiting...");
        initializingRef.current = false;
        return;
      }

      const iceServers = await getIceServers();
      // Compatibility mode is opt-in; default keeps direct+relay candidate policy.
      const forceRelay = localStorage.getItem("hl_compatibility_mode") === "true";
      const config = await getPeerConfigAsync(iceServers, forceRelay);
      config.onLog = addLog;

      peerManagerRef.current = new PeerManager(config);

      // Task #4: Listen for firewall blocked events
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

      // Task #3: Fetch Supabase JWT for signaling authentication
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      // Task #9: Generate a stable, user-linked Peer ID
      const stablePeerId = PeerManager.getRandomId(`hl-${user.id.slice(0, 8)}`);

      // Add timeout wrapper for initialization
      const INIT_TIMEOUT = 45000; // 45 seconds (increased for slower browsers/networks)
      const initPromise = peerManagerRef.current.initialize(stablePeerId, token);
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("PeerManager initialization timed out")), INIT_TIMEOUT);
      });

      const id = await Promise.race([initPromise, timeoutPromise]);
      setMyPeerId(id);
      setIsPeerReady(true);
      addLog("✓ Peer manager initialized successfully");

      // Publish initial send presence state for user-based peer resolution.
      updateUserPresence(user.id, {
        active_peer_id: id,
        presence_mode: "send",
        presence_session_id: presenceSessionIdRef.current,
      }).catch((err) => {
        logger.error({ err }, "[SEND] Failed to publish send presence");
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const initError = `Failed to connect to signaling server: ${msg}`;
      addLog(`✗ Error: ${msg}`);
      maybeSuggestCompatibilityMode(initError);
      dispatchTransfer({ type: "PEER_INIT_FAILURE", error: initError });
    } finally {
      initializingRef.current = false;
    }
  }, [
    addLog,
    dispatchTransfer,
    maybeSuggestCompatibilityMode,
    setError,
    setIsPeerReady,
    setMyPeerId,
    user,
  ]);

  useEffect(() => {
    if (!user?.id || !myPeerId || !isPeerReady) {
      return;
    }

    const presenceMode: PeerPresenceMode = isTransferActive ? "busy" : "send";

    const publishPresence = () => {
      updateUserPresence(user.id, {
        active_peer_id: myPeerId,
        presence_mode: presenceMode,
        presence_session_id: presenceSessionIdRef.current,
      }).catch((err) => {
        logger.warn({ err, mode: presenceMode }, "[SEND] Failed to heartbeat send presence");
      });
    };

    publishPresence();
    const intervalId = window.setInterval(publishPresence, 12_000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [isPeerReady, isTransferActive, myPeerId, user?.id]);

  useEffect(() => {
    const sessionId = presenceSessionIdRef.current;
    checkAuthAndInitPeer();
    return () => {
      void clearOwnPresenceIfSessionMatches(sessionId);
      if (peerManagerRef.current) {
        peerManagerRef.current.destroy();
      }
      if (connectTimeoutRef.current) {
        clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }
    };
  }, [checkAuthAndInitPeer]);

  const resetSend = useCallback(() => {
    isResettingRef.current = true;
    dispatchTransfer({ type: "RESET" });
    setTransferId(null);
    setShowCompatibilitySuggestion(false);
    setPendingCompatibilityRetry(false);
    setPendingManualRetry(false);
    if (fileSenderRef.current) {
      fileSenderRef.current.cancel();
      fileSenderRef.current = null;
    }
    if (connectionRef.current) {
      const conn = connectionRef.current;
      connectionRef.current = null;
      try {
        conn.close();
      } catch {
        // Safe to ignore
      }
    }
    onResetRef.current?.();
    setTimeout(() => {
      isResettingRef.current = false;
    }, 0);
  }, [dispatchTransfer, setShowCompatibilitySuggestion, setTransferId]);

  const handleCancelClick = useCallback(() => {
    setShowCancelModal(true);
  }, [setShowCancelModal]);

  const confirmCancel = useCallback(async () => {
    setShowCancelModal(false);
    if (fileSenderRef.current) {
      fileSenderRef.current.cancel();
    }
    trackCancelReason("send", "sender_manual_cancel", transferStatusRef.current);
    dispatchTransfer({ type: "CANCEL" });
    if (transferId) {
      try {
        await updateTransferStatus(transferId, "cancelled");
      } catch (err) {
        logger.error({ err }, "[SEND] Failed to update transfer status to cancelled");
      }
    }
  }, [dispatchTransfer, setShowCancelModal, transferId]);

  const handlePauseResume = useCallback(() => {
    if (!fileSenderRef.current) return;
    if (isPaused) {
      fileSenderRef.current.resume();
      dispatchTransfer({ type: "RESUME" });
    } else {
      fileSenderRef.current.pause();
      dispatchTransfer({ type: "PAUSE", pausedBy: "local" });
    }
  }, [isPaused, dispatchTransfer]);

  const handleSend = useCallback(async () => {
    markFlowAttempted("send");

    if (!file) {
      const message = "Select a file before sending.";
      setError(message);
      addLog(`✗ ${message}`);
      toast.error(message);
      return;
    }

    const fallbackPeerId = normalizeReceiverPeerId(receiverPeerId);
    const resolution = await resolveFreshTargetPeer(fallbackPeerId);
    const targetPeerId = normalizeReceiverPeerId(resolution.peerId || fallbackPeerId);

    if (resolution.userId) {
      setResolvedTargetUserId(resolution.userId);
    }

    if (!targetPeerId) {
      const message =
        targetUserId || resolvedTargetUserId
          ? "Peer is not currently in receive mode. Ask them to open Receive and try again."
          : "Enter a valid receiver code.";
      setError(message);
      addLog(`✗ ${message}`);
      toast.error(message);
      return;
    }

    if (
      resolution.presence &&
      isPeerPresenceFresh(resolution.presence) &&
      resolution.presence.presence_mode !== "receive"
    ) {
      const mode = resolution.presence.presence_mode;
      const message =
        mode === "busy"
          ? "Peer is currently busy in another transfer. Try again shortly."
          : "Peer is not in receive mode. Ask them to open Receive and try again.";
      setError(message);
      addLog(`✗ ${message}`);
      toast.error(message);
      return;
    }

    if (!peerManagerRef.current || !isPeerReady || !user) {
      const message = "System not ready yet. Wait for signaling initialization.";
      setError(message);
      addLog(`✗ ${message}`);
      toast.error(message);
      return;
    }

    try {
      setError("");
      setShowCompatibilitySuggestion(false);
      dispatchTransfer({ type: "CONNECT" });
      addLog(`Connecting to peer: ${targetPeerId}...`);

      if (connectionRef.current) {
        try {
          connectionRef.current.close();
        } catch {
          // No-op: safe to ignore
        }
        connectionRef.current = null;
      }
      if (connectTimeoutRef.current) {
        clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }

      const conn = peerManagerRef.current.connectToPeer(targetPeerId);
      connectionRef.current = conn;

      const CONNECT_OPEN_TIMEOUT_MS = 25000;
      let channelOpened = false;
      const connectTimeout = setTimeout(() => {
        if (channelOpened) return;
        if (connectionRef.current !== conn) return; // Guard against overridden connection attempts
        const timeoutMessage =
          "Connection timed out before channel opened. Verify receiver code and try Compatibility Mode.";
        setError(timeoutMessage);
        maybeSuggestCompatibilityMode(timeoutMessage);
        addLog(`✗ ${timeoutMessage}`);
        playErrorSound();
        dispatchTransfer({ type: "FAIL", error: timeoutMessage });
        try {
          conn.close();
        } catch {
          // No-op: closing an already-closed connection is safe to ignore
        }
      }, CONNECT_OPEN_TIMEOUT_MS);
      connectTimeoutRef.current = connectTimeout;

      const clearConnectTimeout = () => {
        clearTimeout(connectTimeout);
        if (connectTimeoutRef.current === connectTimeout) {
          connectTimeoutRef.current = null;
        }
      };

      conn.on("open", async () => {
        channelOpened = true;
        clearConnectTimeout();
        if (isResettingRef.current || connectionRef.current !== conn) return;
        logger.debug({ receiverPeerId: targetPeerId }, "[useSendTransfer] Connection opened");
        try {
          addLog("✓ Connection established");
          playConnectionSound();
          vibrate([50]);

          let receiverUserId = resolution.userId;
          if (!receiverUserId) {
            const mappedPresence = await resolvePeerPresenceByPeerId(targetPeerId);
            receiverUserId = mappedPresence?.user_id || null;
          }
          if (receiverUserId) {
            setResolvedTargetUserId(receiverUserId);
          }

          const dbTransfer = await createTransfer(user.id, {
            filename: file.name,
            fileSize: file.size,
            receiverId: receiverUserId || undefined,
          });
          const dbId = dbTransfer?.id || "";
          setTransferId(dbId);

          const sender = new FileSender(file, conn, dbId);
          sender.setOnLog(addLog);
          fileSenderRef.current = sender;

          if (password) {
            await sender.setPassword(password);
          }

          addLog("Sending file offer...");
          logger.debug(
            { filename: file.name, fileSize: file.size },
            "[useSendTransfer] Sending file offer"
          );
          await sender.sendOffer();
          dispatchTransfer({ type: "AWAIT_ACCEPTANCE" });

          sender.onAccepted(() => {
            logger.debug("[useSendTransfer] Peer accepted the file");
            dispatchTransfer({
              type: "START_TRANSFER",
              totalBytes: file.size,
            });
            addLog("✓ Peer accepted the file");
          });

          sender.onPauseChange((paused) => {
            if (paused) {
              dispatchTransfer({ type: "PAUSE", pausedBy: "remote" });
            } else {
              dispatchTransfer({ type: "RESUME" });
            }
          });

          sender.onReject(() => {
            setError("Transfer rejected by receiver");
            setShowCompatibilitySuggestion(false);
            addLog("✗ Transfer rejected");
            playErrorSound();
            trackCancelReason("send", "receiver_rejected_offer", transferStatusRef.current);
            dispatchTransfer({ type: "FAIL", error: "Transfer rejected by receiver" });
          });

          sender.onCancel(() => {
            setError("Transfer cancelled by receiver");
            setShowCompatibilitySuggestion(false);
            addLog("✗ Transfer cancelled");
            playErrorSound();
            trackCancelReason("send", "receiver_cancelled_transfer", transferStatusRef.current);
            dispatchTransfer({ type: "FAIL", error: "Transfer cancelled by receiver" });
          });

          await sender.startTransfer((p) => {
            dispatchTransfer({
              type: "PROGRESS",
              bytesTransferred: p.bytesTransferred,
              speed: p.speed,
              remaining: p.timeRemaining,
              chunkSize: p.chunkSize,
              windowSize: p.windowSize,
            });
            // Removed redundant onData call here as Progress is handled via dispatch
          });

          if (dbId) {
            await updateTransferStatus(dbId, "complete");
          }
          trackFirstSuccessIfNeeded("send", user.id, {
            fileSize: file.size,
            usedPassword: Boolean(password),
            compatibilityMode: isCompatibilityModeEnabled,
          });
          dispatchTransfer({ type: "COMPLETE" });
          addLog("✓ Transfer complete!");
          playSuccessSound();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          setError(`Transfer failed: ${msg}`);
          maybeSuggestCompatibilityMode(msg);
          addLog(`✗ Error: ${msg}`);
          playErrorSound();
          dispatchTransfer({ type: "FAIL", error: msg });
        }
      });

      conn.on("data", (data: unknown) => {
        if (isResettingRef.current || connectionRef.current !== conn) return;
        try {
          // Task: Fix Chat Reception - This listener handles chat messages
          // and other non-transfer control messages.
          onDataRef.current?.(data);

          const message = validatePeerMessage(data);
          if (message && message.type === "receiver-busy") {
            const errorMessage = "Receiver is busy with another transfer.";
            setError(errorMessage);
            addLog(`✗ ${errorMessage}`);
            playErrorSound();
            dispatchTransfer({ type: "FAIL", error: errorMessage });
            conn.close();
            return;
          }
          if (message && message.type === "chunk-ack") {
            // Handled internally by FileSender
          }
        } catch (err) {
          logger.error({ err }, "[SEND] Invalid peer message");
        }
      });

      conn.on("error", (err: unknown) => {
        clearConnectTimeout();
        if (isResettingRef.current || connectionRef.current !== conn) return;
        const msg = err instanceof Error ? err.message : String(err);
        const errorMessage = `Connection error: ${msg}`;
        setError(errorMessage);
        maybeSuggestCompatibilityMode(errorMessage);
        addLog(`✗ ${errorMessage}`);
        playErrorSound();
        dispatchTransfer({ type: "FAIL", error: errorMessage });
      });

      conn.on("close", () => {
        clearConnectTimeout();
        if (isResettingRef.current || connectionRef.current !== conn) return;
        // Use ref to avoid stale closure - check current status from FileSender
        const currentStatus = fileSenderRef.current?.getStatus();
        if (currentStatus !== "complete") {
          const errorMessage = "Connection closed";
          setError(errorMessage);
          maybeSuggestCompatibilityMode(errorMessage);
          addLog(`✗ ${errorMessage}`);
          dispatchTransfer({ type: "FAIL", error: errorMessage });
        }
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const startError = `Failed to initiate transfer: ${msg}`;
      setError(startError);
      maybeSuggestCompatibilityMode(startError);
      addLog(`✗ Error: ${msg}`);
      playErrorSound();
      resetSend();
    }
  }, [
    file,
    receiverPeerId,
    user,
    password,
    targetUserId,
    resolvedTargetUserId,
    isPeerReady,
    isCompatibilityModeEnabled,
    addLog,
    dispatchTransfer,
    resetSend,
    vibrate,
    maybeSuggestCompatibilityMode,
    resolveFreshTargetPeer,
    setError,
    setResolvedTargetUserId,
    setShowCompatibilitySuggestion,
    setTransferId,
    // transferState.status removed - we now use fileSenderRef.current?.getStatus() to avoid stale closure
  ]);

  const handleEnableCompatibilityMode = useCallback(async () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("hl_compatibility_mode", "true");
    }

    trackRetryPathway("send", "compatibility", transferStatusRef.current);
    setIsCompatibilityModeEnabled(true);
    setShowCompatibilitySuggestion(false);
    setPendingCompatibilityRetry(true);
    setPendingManualRetry(false);

    addLog("[SYS] Compatibility Mode enabled. Retrying with relay connection...");
    toast.success("Compatibility Mode enabled. Retrying transfer...");

    resetSend();

    if (peerManagerRef.current) {
      peerManagerRef.current.destroy();
      peerManagerRef.current = null;
    }

    initializingRef.current = false;
    setIsPeerReady(false);
    setMyPeerId("");

    await checkAuthAndInitPeer();
  }, [
    addLog,
    checkAuthAndInitPeer,
    resetSend,
    setIsCompatibilityModeEnabled,
    setIsPeerReady,
    setMyPeerId,
    setShowCompatibilitySuggestion,
  ]);

  const retrySend = useCallback(async () => {
    trackRetryPathway("send", "normal", transferStatusRef.current);

    const targetPeerId = normalizeReceiverPeerId(receiverPeerId);
    const hasUserTarget = Boolean((targetUserId || resolvedTargetUserId || "").trim());
    if (!file || (!targetPeerId && !hasUserTarget)) {
      resetSend();
      return;
    }

    dispatchTransfer({ type: "RESET" });
    setError("");
    setShowCompatibilitySuggestion(false);
    setPendingCompatibilityRetry(false);
    setPendingManualRetry(true);

    if (fileSenderRef.current) {
      fileSenderRef.current.cancel();
      fileSenderRef.current = null;
    }

    if (connectionRef.current) {
      try {
        connectionRef.current.close();
      } catch {
        // No-op: connection may already be closed
      }
      connectionRef.current = null;
    }

    addLog("[SYS] Retrying transfer...");

    if (!peerManagerRef.current || !isPeerReady) {
      await checkAuthAndInitPeer();
    }
  }, [
    addLog,
    checkAuthAndInitPeer,
    dispatchTransfer,
    file,
    isPeerReady,
    receiverPeerId,
    resetSend,
    targetUserId,
    resolvedTargetUserId,
    setError,
    setShowCompatibilitySuggestion,
  ]);

  useEffect(() => {
    if ((!pendingCompatibilityRetry && !pendingManualRetry) || !isPeerReady) return;
    setPendingCompatibilityRetry(false);
    setPendingManualRetry(false);
    void handleSend();
  }, [handleSend, isPeerReady, pendingCompatibilityRetry, pendingManualRetry]);

  return {
    transferState,
    error,
    isPeerReady,
    resolvedTargetUserId,
    myPeerId,
    isWakeLockActive,
    showBackModal,
    confirmBackNavigation,
    cancelBackNavigation,
    connectionRef,
    peerManagerRef,
    handleSend,
    handlePauseResume,
    handleCancelClick,
    confirmCancel,
    showCancelModal,
    setShowCancelModal,
    resetSend,
    retrySend,
    isCompatibilityModeEnabled,
    showCompatibilitySuggestion,
    handleEnableCompatibilityMode,
  };
}
