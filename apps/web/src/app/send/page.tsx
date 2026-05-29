"use client";

import { useState, useCallback, useEffect, Suspense } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams, useRouter } from "next/navigation";
import { useRequireAuth } from "@/lib/hooks/use-require-auth";
import { useSendTransfer } from "@/lib/hooks/use-send-transfer";
import { useFileSelection } from "@/lib/hooks/use-file-selection";
import { useChat } from "@/lib/hooks/use-chat";
import ConfirmLeaveModal from "@/components/confirm-leave-modal";
import ConfirmCancelModal from "@/components/confirm-cancel-modal";
import PasswordModal from "@/components/password-modal";
import ChatDrawer from "@/components/chat-drawer";
import QRScannerModal from "@/components/qr-scanner-modal";
import SendFileWorkspace from "@/components/transfer/send-file-workspace";
import SendControlPanel from "@/components/transfer/send-control-panel";
import TransferProgressPanel from "@/components/transfer/transfer-progress-panel";
import TransferVisualizer from "@/components/transfer/transfer-visualizer";
import MobileTransferActionBar from "@/components/transfer/mobile-transfer-action-bar";
import TransferStageGuide from "@/components/transfer/transfer-stage-guide";
import RadarVisualizer from "@/components/transfer/radar-visualizer";
import TransferFailedState from "@/components/transfer/transfer-failed-state";
import TransferCompleteState from "@/components/transfer/transfer-complete-state";
import TerminalLog from "@/components/transfer/terminal-log";
import ChatFAB from "@/components/transfer/chat-fab";
import DragOverlay from "@/components/transfer/drag-overlay";
import TransferPageChrome from "@/components/transfer/transfer-page-chrome";
import { Modal } from "@/components/ui/modal";
import { cancelZip } from "@/lib/utils/zip-helper";

import { db } from "@/lib/storage/db";
import { logger, formatFileSize } from "@repo/utils";
import {
  getUserProfile,
  isPeerPresenceFresh,
  resolvePeerPresenceByUserId,
  type UserProfile,
} from "@/lib/services/profile-service";
import { trackRetryPathway } from "@/lib/monitoring/ui-observability";
import { toast } from "sonner";

function SendPageContent() {
  const searchParams = useSearchParams();
  const t = useTranslations("send");
  const router = useRouter();
  const { user } = useRequireAuth();

  // --- Page-only UI state ---
  const [receiverPeerId, setReceiverPeerId] = useState("");
  const [targetUserId, setTargetUserId] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [swStatus, setSwStatus] = useState<"not_registered" | "installing" | "active" | "error">(
    "not_registered"
  );
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [logs, setLogs] = useState<string[]>([
    "[SYS] Terminal initialized",
    "[SYS] Awaiting transfer session",
  ]);

  const addLog = useCallback((message: string) => {
    setLogs((prev) => [...prev, message]);
  }, []);

  // --- File selection hook ---
  const {
    file,
    setFile,
    isDraggingOver,
    isProcessing,
    isZipping,
    zipProgress,
    error: fileError,
    fileInputRef,
    processFiles,
    handleFileSelect,
    handleDrop,
    removeFile,
  } = useFileSelection({ onLog: addLog });

  // --- Chat hook ---
  const chat = useChat(user?.id);

  // --- Fetch Profile ---
  useEffect(() => {
    if (user?.id) {
      getUserProfile(user.id)
        .then(setProfile)
        .catch((err) => {
          logger.error({ err }, "Failed to fetch user profile for chat");
        });
    }
  }, [user?.id]);

  // --- Transfer hook ---
  const {
    transferState,
    isPeerReady,
    myPeerId,
    resolvedTargetUserId,
    error: transferError,
    connectionRef,
    peerManagerRef,
    handleSend,
    resetSend,
    handlePauseResume,
    handleCancelClick,
    isWakeLockActive,
    showBackModal,
    confirmBackNavigation,
    cancelBackNavigation,
    showCancelModal,
    setShowCancelModal,
    confirmCancel,
    isCompatibilityModeEnabled,
    showCompatibilitySuggestion,
    handleEnableCompatibilityMode,
  } = useSendTransfer({
    user,
    file,
    receiverPeerId,
    targetUserId,
    password,
    onData: chat.handleIncomingData,
    onPeerIdResolved: (resolvedPeerId) => {
      setReceiverPeerId(resolvedPeerId);
    },
    onLog: addLog,
    onReset: () => {
      setFile(null);
      if (!searchParams?.get("peerId")) {
        setReceiverPeerId("");
      }
      if (!searchParams?.get("userId")) {
        setTargetUserId(null);
      }
      setLogs(["Initializing WebRTC handshake...", "Waiting for peer connection..."]);
    },
  });

  const error = fileError || transferError;

  // --- PWA Share Target Handling ---
  useEffect(() => {
    const shared = searchParams?.get("shared");
    const isShared = shared === "true";
    const title = searchParams?.get("title");
    const text = searchParams?.get("text");
    const url = searchParams?.get("url");

    if (
      shared === "middleware_bypass" ||
      shared === "legacy_fallback" ||
      shared === "failed_sw_bypass"
    ) {
      // setError handled via fileError state in useFileSelection — not critical for PWA share
    }

    if (isShared) {
      // PWA share-target: attempt to read files stored by the service worker
      // via the shared Dexie store. If no record exists, fall through to URL params.
      (async () => {
        try {
          const sharedFile = await db.files.get("pwa-share-latest");
          if (sharedFile) {
            addLog("✓ Loading shared content from System");
            await processFiles([
              new File([sharedFile.data], "shared_content", { type: sharedFile.fileType }),
            ]);
            await db.files.delete("pwa-share-latest");
          }
        } catch {
          logger.error({}, "Failed to load PWA shared data from Dexie");
        }
      })();
    } else if (title || text || url) {
      const content = [
        title ? `Title: ${title}` : "",
        text ? `Text: ${text}` : "",
        url ? `URL: ${url}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      if (content) {
        const sharedFile = new File([content], "shared_content.txt", { type: "text/plain" });
        setFile(sharedFile);
        addLog("✓ Received shared content from system");
      }
    }

    // Service Worker status
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => setSwStatus(reg.active ? "active" : "installing"))
        .catch(() => setSwStatus("error"));
      navigator.serviceWorker.addEventListener("controllerchange", () => setSwStatus("active"));
    }
  }, [searchParams, addLog, processFiles, setFile]);

  // --- Pre-fill peer ID from URL ---
  useEffect(() => {
    const peerId = searchParams?.get("peerId");
    const userId = searchParams?.get("userId");

    if (peerId) {
      setReceiverPeerId(peerId);
    } else if (userId) {
      setReceiverPeerId("");
    }

    if (userId) {
      setTargetUserId(userId);
    }
  }, [searchParams]);

  const handleRefreshLinkedRoute = useCallback(async () => {
    const durableUserId = (
      resolvedTargetUserId ||
      targetUserId ||
      searchParams?.get("userId") ||
      ""
    ).trim();

    if (!durableUserId) {
      toast.error("No linked user route found to refresh.");
      return;
    }

    try {
      const presence = await resolvePeerPresenceByUserId(durableUserId);
      if (!presence || !isPeerPresenceFresh(presence) || !presence.active_peer_id) {
        toast.error("Linked receiver appears offline.");
        addLog("[SYS] Linked receiver route is currently offline.");
        return;
      }

      const latestPeerId = presence.active_peer_id.trim();
      if (!latestPeerId) {
        toast.error("Linked receiver route is currently unavailable.");
        return;
      }

      setReceiverPeerId(latestPeerId);
      const modeNote =
        presence.presence_mode === "receive" ? "" : ` (current mode: ${presence.presence_mode})`;
      addLog(`[SYS] Linked receiver route refreshed to ${latestPeerId.slice(0, 8)}...${modeNote}`);

      if (presence.presence_mode === "receive") {
        trackRetryPathway("send", "route_refresh", transferState.status);
        toast.success("Linked receiver route refreshed.");
      } else if (presence.presence_mode === "busy") {
        trackRetryPathway("send", "route_refresh", transferState.status);
        toast.warning("Receiver route refreshed, but they are currently busy.");
      } else {
        trackRetryPathway("send", "route_refresh", transferState.status);
        toast.warning("Receiver route refreshed, but they are not in receive mode.");
      }
    } catch (err) {
      logger.warn({ err }, "Failed to refresh linked receiver route");
      toast.error("Failed to refresh linked receiver route.");
    }
  }, [addLog, resolvedTargetUserId, searchParams, targetUserId, transferState.status]);

  const hasUserIdInUrl = Boolean((searchParams?.get("userId") || "").trim());
  const showMobileTransferActions =
    transferState.status === "transferring" || transferState.status === "paused";
  const transferProgressPercent =
    transferState.totalBytes > 0
      ? (transferState.bytesTransferred / transferState.totalBytes) * 100
      : undefined;

  return (
    <div
      className={`bg-transparent min-h-screen text-background-dark dark:text-white overflow-x-hidden font-display flex flex-col ${
        showMobileTransferActions ? "pb-24 md:pb-0" : ""
      }`}
      data-testid="send-page"
      data-peer-id={myPeerId || ""}
    >
      <ConfirmLeaveModal
        isOpen={showBackModal}
        onConfirm={confirmBackNavigation}
        onCancel={cancelBackNavigation}
      />
      <ConfirmCancelModal
        isOpen={showCancelModal}
        onConfirm={confirmCancel}
        onCancel={() => setShowCancelModal(false)}
        transferType="sending"
      />

      <PasswordModal
        isOpen={showPasswordModal}
        title="Set Encryption Password"
        description="Create a password to encrypt this file. The receiver will need this password to decrypt the file."
        onSubmit={(pw) => {
          setPassword(pw);
          setShowPasswordModal(false);
          addLog("> Password set for encryption");
        }}
        onCancel={() => setShowPasswordModal(false)}
        isCreation={true}
      />

      <TransferPageChrome
        flow="send"
        status={transferState.status}
        hasError={Boolean(error)}
        progressPercent={transferProgressPercent}
        peerId={receiverPeerId || myPeerId}
        isPeerReady={isPeerReady}
        compatibilityModeEnabled={isCompatibilityModeEnabled}
        encryptionEnabled={Boolean(password)}
        speedBytesPerSecond={transferState.speedBytesPerSecond || undefined}
        onBackCheck={() => {
          const isActive =
            transferState.status === "connecting" ||
            transferState.status === "awaiting_acceptance" ||
            transferState.status === "transferring";
          if (isActive) {
            setShowCancelModal(true);
            return false;
          }
          return true;
        }}
        controlsId="send-controls"
        logsId="send-logs"
        diagnosticsId="send-diagnostics"
        controlsLabel="send controls"
        logsLabel="transfer logs"
        diagnosticsLabel="diagnostics"
      />

      <main className="flex-grow flex flex-col relative">
        <section className="flex-1 flex flex-col relative">
          <div className="flex-1 p-6 md:p-12 flex flex-col max-w-7xl mx-auto w-full gap-8">
            <TransferStageGuide
              flow="send"
              status={transferState.status}
              isPeerReady={isPeerReady}
            />

            {/* === IDLE STATE === */}
            {transferState.status === "idle" && (
              <div className="flex flex-col gap-6 w-full flex-1">
                <section
                  id="send-controls"
                  data-testid="send-main-panel"
                  className="rounded-xl bg-black/20 border border-white/10 p-6 md:p-7"
                >
                  <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 border-b border-white/10 pb-4 mb-6">
                    <div>
                      <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white uppercase">
                        {t("sendFile")}
                      </h1>
                      <p className="text-sm text-gray-400 mt-1">{t("dropFile")}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-gray-400">
                      <span
                        className={`inline-flex size-2 rounded-full ${isPeerReady ? "bg-green-400" : "bg-gray-500"}`}
                      />
                      <span className="break-words [overflow-wrap:anywhere]">
                        {isPeerReady ? "Ready to transfer" : "Getting connection ready"}
                      </span>
                      {swStatus !== "active" && (
                        <span className="ml-2 px-2 py-0.5 rounded-full border border-bauhaus-red/50 text-bauhaus-red">
                          {t("updatePending")}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                    <div className="xl:col-span-8">
                      <SendFileWorkspace
                        file={file}
                        fileInputRef={fileInputRef}
                        onDrop={handleDrop}
                        onFileSelect={handleFileSelect}
                        onRemoveFile={removeFile}
                      />
                    </div>

                    <div className="xl:col-span-4 h-full">
                      <SendControlPanel
                        receiverPeerId={receiverPeerId}
                        hasUserTarget={Boolean((resolvedTargetUserId || targetUserId || "").trim())}
                        showRefreshTarget={hasUserIdInUrl}
                        onPeerIdChange={(value) => {
                          setReceiverPeerId(value);
                          setTargetUserId(null);
                        }}
                        onQRScan={() => setShowQRScanner(true)}
                        onRefreshTarget={() => {
                          void handleRefreshLinkedRoute();
                        }}
                        password={password}
                        onSetPassword={() => setShowPasswordModal(true)}
                        onRemovePassword={() => setPassword("")}
                        onSend={handleSend}
                        isPeerReady={isPeerReady}
                        hasFile={!!file}
                      />
                    </div>

                    {error && (
                      <div
                        data-testid="send-error-banner"
                        className="xl:col-span-12 bg-bauhaus-red/10 border border-bauhaus-red/30 px-4 py-3"
                      >
                        <p className="text-sm text-bauhaus-red font-medium">{error}</p>
                      </div>
                    )}
                  </div>
                </section>

                <section
                  id="send-diagnostics"
                  data-testid="send-connection-details"
                  className="rounded-xl border border-white/10 bg-black/20 p-4 md:p-6"
                >
                  <details>
                    <summary className="cursor-pointer list-none flex items-center justify-between text-xs md:text-sm font-bold uppercase tracking-[0.12em] text-gray-300">
                      <span>{t("connectionDetails")}</span>
                      <span className="material-symbols-outlined text-base">{"expand_more"}</span>
                    </summary>
                    <div className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-6">
                      <RadarVisualizer
                        status={transferState.status}
                        isPeerReady={isPeerReady}
                        className="min-h-[260px] rounded-xl border border-white/10 bg-black/20"
                      />

                      <div id="send-logs">
                        <TerminalLog
                          logs={logs}
                          className="min-h-[260px]"
                          defaultCollapsed={true}
                        />
                      </div>
                    </div>
                  </details>
                </section>
              </div>
            )}

            {/* === PROCESSING FILES MODAL === */}
            <Modal isOpen={isProcessing} showCloseButton={false}>
              <div className="text-center rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5">
                <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-primary flex items-center justify-center shadow-[0_0_24px_rgba(255,229,0,0.18)]">
                  <span className="material-symbols-outlined text-3xl text-black animate-spin">
                    {"hourglass_empty"}
                  </span>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2 uppercase">{t("processing")}</h3>
                <p className="text-gray-400 font-mono text-sm">{t("readingFiles")}</p>
              </div>
            </Modal>

            {/* === ZIPPING MODAL === */}
            <Modal isOpen={isZipping} showCloseButton={false}>
              <div className="text-center rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5">
                <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-primary flex items-center justify-center animate-pulse shadow-[0_0_24px_rgba(255,229,0,0.18)]">
                  <span className="material-symbols-outlined text-3xl text-black animate-spin">
                    {"folder_zip"}
                  </span>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2 uppercase">{t("compressing")}</h3>
                <p className="text-gray-400 mb-6 font-mono text-sm">{t("preparing")}</p>
                <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden mb-2">
                  <div
                    className="h-full bg-primary transition-all duration-300 ease-out"
                    style={{ width: `${zipProgress}%` }}
                  />
                </div>
                <p className="text-primary font-mono text-xs mb-6">{zipProgress.toFixed(0)}%</p>
                <button
                  onClick={() => {
                    cancelZip();
                    addLog("[SYS] Zipping cancelled by user");
                  }}
                  className="px-6 py-2 bg-red-600 hover:bg-red-700 text-white font-mono text-sm transition-colors"
                >
                  {t("cancel")}
                </button>
              </div>
            </Modal>

            {/* === CONNECTING === */}
            {transferState.status === "connecting" && (
              <div className="mx-auto w-full max-w-xl rounded-xl border border-white/10 bg-surface-elevated px-6 py-10 text-center">
                <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-primary flex items-center justify-center animate-pulse">
                  <span className="material-symbols-outlined text-3xl text-black animate-spin">
                    {"sync"}
                  </span>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2 uppercase">{t("connecting")}</h3>
                <p className="text-gray-400 mb-6 font-mono text-sm">{t("establishing")}</p>
                <button
                  onClick={resetSend}
                  className="px-6 py-3 border border-white/20 hover:border-red-500 text-white font-semibold transition-colors"
                >
                  {t("cancel")}
                </button>
              </div>
            )}

            {/* === AWAITING ACCEPTANCE === */}
            {transferState.status === "awaiting_acceptance" && (
              <div className="mx-auto w-full max-w-xl rounded-xl border border-white/10 bg-surface-elevated px-6 py-10 text-center">
                <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-primary flex items-center justify-center animate-pulse">
                  <span
                    className="material-symbols-outlined text-3xl text-black"
                    aria-hidden="true"
                  >
                    {"hourglass_empty"}
                  </span>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2 uppercase">
                  {t("waitingForReceiver")}
                </h3>
                <p className="text-gray-400 mb-2 font-mono text-sm">{t("fileOfferSent")}</p>
                <p className="text-muted mb-6 font-mono text-xs">
                  {t("waitingFor")} {receiverPeerId.slice(0, 8)}... to accept
                </p>
                <button
                  onClick={resetSend}
                  className="px-6 py-3 border border-white/20 hover:border-red-500 text-white font-semibold transition-colors"
                >
                  {t("cancelOffer")}
                </button>
              </div>
            )}

            {/* === TRANSFERRING / PAUSED === */}
            {(transferState.status === "transferring" || transferState.status === "paused") &&
              file &&
              transferState.totalBytes > 0 && (
                <div className="flex flex-col gap-8 w-full h-full">
                  {/* Page Header */}
                  <div className="rounded-xl border border-white/10 bg-gradient-to-r from-bauhaus-red/10 via-white/[0.02] to-primary/10 p-5 md:p-7">
                    <div className="flex flex-col gap-1">
                      <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white uppercase">
                        {t("sender")} <span className="text-primary">{t("monitor")}</span>
                      </h1>
                      <div className="flex items-center gap-2 text-muted font-mono text-xs md:text-sm">
                        <span className="material-symbols-outlined text-sm">{"lock"}</span>
                        <span>{t("secureInfo")}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start w-full">
                    {/* Left Column - Transfer Workspace */}
                    <div id="send-controls" className="lg:col-span-7 flex flex-col gap-6">
                      <TransferProgressPanel
                        peerId={receiverPeerId}
                        fileName={file.name}
                        percentage={
                          (transferState.bytesTransferred / transferState.totalBytes) * 100
                        }
                        isPaused={transferState.status === "paused"}
                        pausedBy={transferState.pausedBy}
                        speed={transferState.speedBytesPerSecond || 0}
                        timeRemaining={transferState.estimatedSecondsRemaining || 0}
                        onPauseResume={handlePauseResume}
                        onCancel={handleCancelClick}
                        direction="uplink"
                        isWakeLockActive={isWakeLockActive}
                        chunkSize={transferState.chunkSize}
                        windowSize={transferState.windowSize}
                        useStickyControlsMobile={true}
                      />
                      <TransferVisualizer
                        isPaused={transferState.status === "paused"}
                        direction="uplink"
                      />
                    </div>

                    {/* Right Column - Diagnostics Dashboard */}
                    <div className="lg:col-span-5 flex flex-col gap-6 bg-black/20 border border-white/10 p-6 rounded-xl">
                      <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5 font-mono">
                          <span className="material-symbols-outlined text-[16px] text-primary">
                            {"analytics"}
                          </span>
                          Live Diagnostics
                        </h3>
                        <span className="text-[10px] uppercase tracking-widest text-green-400 font-mono flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse" />
                          Connected
                        </span>
                      </div>

                      <RadarVisualizer
                        status={transferState.status}
                        isPeerReady={isPeerReady}
                        className="min-h-[220px] rounded-lg border border-white/5 bg-black/40"
                      />

                      <div id="send-logs">
                        <TerminalLog
                          logs={logs}
                          defaultCollapsed={false}
                          className="min-h-[200px]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

            {/* === FAILED === */}
            {transferState.status === "failed" && (
              <TransferFailedState
                error={transferState.error || error || ""}
                peerManagerRef={peerManagerRef}
                onRetry={resetSend}
                showCompatibilityAction={showCompatibilitySuggestion}
                onEnableCompatibilityMode={handleEnableCompatibilityMode}
              />
            )}

            {/* === CANCELLED === */}
            {transferState.status === "cancelled" && (
              <div className="rounded-xl bg-surface p-4 border-l-4 border-gray-500 flex flex-col gap-3">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-3">
                    <div className="rounded-md bg-white/5 p-2">
                      <span className="material-symbols-outlined text-gray-400" aria-hidden="true">
                        {"cancel"}
                      </span>
                    </div>
                    <div>
                      <p className="font-bold text-sm text-gray-300">{t("transferCancelled")}</p>
                      <p className="text-xs text-white/50 font-mono">
                        {file ? formatFileSize(file.size) : "—"} • Cancelled
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  onClick={resetSend}
                  className="w-full h-9 bg-primary text-black text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors hover:bg-white"
                >
                  {t("readyForNew")}
                </button>
              </div>
            )}

            {/* === COMPLETE === */}
            {transferState.status === "complete" && (
              <TransferCompleteState
                fileName={file?.name || "File"}
                onReset={resetSend}
                peerUserId={resolvedTargetUserId || targetUserId || undefined}
                lastKnownPeerId={receiverPeerId || null}
                onSendBack={() => {
                  router.push("/receive");
                }}
              />
            )}

            {/* Terminal Log is rendered in the grid for 'idle', but we still need it for other states */}
            {transferState.status !== "idle" &&
              transferState.status !== "transferring" &&
              transferState.status !== "paused" && (
                <div id="send-logs">
                  <TerminalLog logs={logs} defaultCollapsed={true} />
                </div>
              )}
          </div>
        </section>
      </main>

      {showMobileTransferActions && (
        <MobileTransferActionBar
          isPaused={transferState.status === "paused"}
          pausedBy={transferState.pausedBy}
          onPauseResume={handlePauseResume}
          onCancel={handleCancelClick}
        />
      )}

      {/* Chat */}
      <ChatDrawer
        isOpen={chat.isChatOpen}
        onClose={() => chat.setIsChatOpen(false)}
        messages={chat.messages}
        onSendMessage={(text) =>
          chat.sendMessage(
            text,
            connectionRef.current,
            "",
            profile?.display_name || "Sender",
            myPeerId
          )
        }
        currentUserId={user?.id || "sender"}
        peerId={receiverPeerId}
      />

      {transferState.status !== "idle" && (
        <ChatFAB
          hasUnread={chat.hasUnread}
          liftForMobileBar={showMobileTransferActions}
          onClick={() => {
            chat.setIsChatOpen(true);
            chat.setHasUnread(false);
          }}
        />
      )}

      {/* Drag Overlay */}
      {isDraggingOver && <DragOverlay />}

      {/* QR Scanner */}
      <QRScannerModal
        isOpen={showQRScanner}
        onScan={(scannedPeerId) => {
          let parsedPeerId = scannedPeerId.trim();
          let parsedUserId: string | null = null;

          if (parsedPeerId.includes("userId=") || parsedPeerId.includes("peerId=")) {
            try {
              const url = new URL(parsedPeerId);
              parsedUserId = (url.searchParams.get("userId") || "").trim() || null;
              const urlPeerId = (url.searchParams.get("peerId") || "").trim();
              parsedPeerId = urlPeerId || "";
            } catch {
              const userIdMatch = parsedPeerId.match(/[?&]userId=([^&]+)/i);
              const peerIdMatch = parsedPeerId.match(/[?&]peerId=([^&]+)/i);
              parsedUserId = userIdMatch?.[1] ? decodeURIComponent(userIdMatch[1]).trim() : null;
              parsedPeerId = peerIdMatch?.[1] ? decodeURIComponent(peerIdMatch[1]).trim() : "";
            }
          }

          setReceiverPeerId(parsedPeerId);
          setTargetUserId(parsedUserId);
          addLog(
            parsedUserId
              ? "✓ Scanned receiver link and linked target account"
              : `✓ Scanned receiver code: ${(parsedPeerId || scannedPeerId).slice(0, 8)}...`
          );
        }}
        onClose={() => setShowQRScanner(false)}
      />

      <style>{`
        @keyframes scan {
          0% {
            transform: translateY(-50%);
          }
          100% {
            transform: translateY(0%);
          }
        }
      `}</style>
    </div>
  );
}

export default function SendPage() {
  const t = useTranslations("send");
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-surface-deep">
          <div className="flex flex-col items-center gap-4">
            <div className="size-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
            <p className="font-mono text-primary animate-pulse text-xs uppercase tracking-widest">
              {t("preparingTransfer")}
            </p>
          </div>
        </div>
      }
    >
      <SendPageContent />
    </Suspense>
  );
}
