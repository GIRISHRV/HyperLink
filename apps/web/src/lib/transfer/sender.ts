import type { DataConnection } from "peerjs";
import type { PeerMessage, FileOfferPayload, ChunkPayload, TransferProgress } from "@repo/types";
import { generateTransferId, logger } from "@repo/utils";
import { generateSalt, arrayBufferToBase64, deriveKey, encryptChunk } from "@/lib/utils/crypto";
import { validatePeerMessage } from "@/lib/utils/peer-message-validator";
import eventBus from "../events/event-bus";
import { transferMetrics } from "@/lib/monitoring/transfer-metrics";
import type { TransferStatus } from "@/lib/hooks/use-transfer-state";
import { StreamsEngine } from "./streams-engine";

const MIN_CHUNK_SIZE = 64 * 1024; // 64KB minimum
const MAX_CHUNK_SIZE = 1024 * 1024; // 1MB maximum (higher can cause WebRTC buffer issues)
const INITIAL_WINDOW_SIZE = 16;
const MAX_BUFFERED_AMOUNT = 1 * 1024 * 1024; // 1MB total backpressure limit
const BUFFER_LOW_WATERMARK = 256 * 1024; // 256KB for scaling up
const BUFFER_HIGH_WATERMARK = 768 * 1024; // 768KB for scaling down
const RTT_THRESHOLD_FAST = 150; // Scale up if RTT < 150ms (generous to cover IndexedDB writes)
const RTT_THRESHOLD_SLOW = 250; // Scale down if RTT > 250ms
const CONSECUTIVE_FAST_ACKS = 8; // Threshold to scale up chunk size

export class FileSender {
  private file: File;
  private connection: DataConnection;
  private transferId: string;
  private totalChunks: number;
  private currentChunk: number = 0;
  private activeChunks: number = 0; // Number of un-acked chunks in flight
  private chunkSize: number = MIN_CHUNK_SIZE;
  private windowSize: number = INITIAL_WINDOW_SIZE;
  private status: TransferStatus = "idle";
  private bytesSent: number = 0;
  private bytesProcessed: number = 0; // Cumulative file bytes read/sent
  private startTime: number = 0;
  private chunkRanges: Map<number, { start: number; end: number; startTime: number }> = new Map();
  private fastAckCount: number = 0;
  private dbTransferId?: string;
  private progressCallback?: (progress: TransferProgress) => void;
  private rejectTransfer?: (error: Error) => void;
  private cancelCallback?: () => void;
  private pauseCallback?: (paused: boolean) => void;
  private rejectCallback?: () => void;
  private acceptedCallback?: () => void;
  private lastAckTimestamp: number = 0;
  private probeTimer: NodeJS.Timeout | null = null;
  private probeCount: number = 0;
  private readonly PROBE_INTERVAL = 3000;
  private readonly MAX_PROBES = 5;
  // Finalization helpers
  private expectedFileHash?: string | undefined;
  private finalizeTimer: NodeJS.Timeout | null = null;
  private readonly FINALIZE_TIMEOUT = 15000; // ms

  // Encryption state
  private salt?: Uint8Array;
  private cryptoKey?: Uint8Array;
  private onLog?: (msg: string) => void;
  private streamsEngine?: StreamsEngine;

  constructor(file: File, connection: DataConnection, dbTransferId?: string) {
    this.file = file;
    this.connection = connection;
    this.transferId = generateTransferId();
    // totalChunks is now an estimate since size is dynamic
    this.totalChunks = Math.ceil(file.size / MIN_CHUNK_SIZE);
    this.dbTransferId = dbTransferId;
    logger.debug(
      { transferId: this.transferId, dbTransferId, fileSize: file.size },
      "[SENDER] Initialized FileSender with Dynamic Chunking"
    );
  }

  /**
   * Helper to safely get the underlying RTCDataChannel supporting standard PeerJS properties
   */
  private getRawDataChannel(): RTCDataChannel | undefined {
    const peerConn = this.connection as unknown as {
      dataChannel?: RTCDataChannel;
      _dc?: RTCDataChannel;
    };
    return peerConn.dataChannel || peerConn._dc;
  }

  /**
   * Set log subscriber
   */
  setOnLog(callback: (msg: string) => void): void {
    this.onLog = callback;
    this.onLog(`[FS] Reading file metadata: ${this.file.name} (${this.file.size} bytes)`);
  }

  /**
   * Set password for E2E encryption
   */
  async setPassword(password: string): Promise<void> {
    if (!password) return;
    try {
      this.onLog?.("[SEC] Encryption enabled: Generating cryptographic salt...");
      this.salt = generateSalt();
      logger.debug({ saltLength: this.salt.length }, "[SENDER] Generated salt");
      this.cryptoKey = await deriveKey(password, this.salt);
      logger.debug("[SENDER] 🔐 Encryption enabled and key derived");
      this.onLog?.("[SEC] 🔐 Key derived successfully.");
    } catch (e) {
      logger.error({ e }, "[SENDER] Failed to setup encryption");
      this.onLog?.("[ERR] [SEC] Encryption setup failed");
      throw new Error("Encryption setup failed");
    }
  }

  /**
   * Send file offer to receiver with defensive check
   */
  async sendOffer(): Promise<string> {
    // Compute file SHA-256 to enable end-to-end verification by receiver
    let fileHashBase64: string | undefined;
    try {
      const buf = await this.file.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      // crypto.subtle.digest returns an ArrayBuffer; convert to Uint8Array for helper
      fileHashBase64 = arrayBufferToBase64(new Uint8Array(digest));
      logger.debug({ hash: fileHashBase64?.slice(0, 8) }, "[SENDER] File hash computed (SHA-256)");
      // Emit structured event for the offer including file hash
      eventBus.dispatchEvent({
        type: "TRANSFER_OFFER",
        transferId: this.transferId,
        filename: this.file.name,
        fileSize: this.file.size,
        totalChunks: this.totalChunks,
        fileHash: fileHashBase64,
      });
    } catch (e) {
      logger.warn({ e }, "[SENDER] Failed to compute file hash before offer (continuing)");
    }
    const saltBase64 = this.salt ? arrayBufferToBase64(this.salt) : undefined;
    logger.debug(
      {
        isEncrypted: !!this.cryptoKey,
        hasSalt: !!this.salt,
        saltLength: this.salt?.length,
        saltBase64Length: saltBase64?.length,
        saltFirst4Bytes: this.salt ? Array.from(this.salt.slice(0, 4)) : undefined,
        saltBase64: saltBase64,
      },
      "[SENDER] Preparing file offer"
    );

    const offerMessage: PeerMessage<FileOfferPayload> = {
      type: "file-offer",
      transferId: this.transferId,
      payload: {
        filename: this.file.name,
        fileSize: this.file.size,
        fileType: this.file.type,
        totalChunks: this.totalChunks,
        dbTransferId: this.dbTransferId,
        isEncrypted: !!this.cryptoKey,
        salt: saltBase64,
        fileHash: fileHashBase64,
      },
      timestamp: Date.now(),
    };

    // Persist expected hash for later verification
    this.expectedFileHash = fileHashBase64;

    logger.debug({ offerMessage }, "[SENDER] 📤 Sending FILE-OFFER to receiver");
    this.onLog?.(
      `[SDP] 📤 Sending FILE-OFFER to receiver (Encrypted: ${this.cryptoKey ? "Yes" : "No"})`
    );
    await this.safeSend(offerMessage);
    logger.debug("[SENDER] ✅ FILE-OFFER sent successfully");
    return this.transferId;
  }

  /**
   * Start transfer — delegates to StreamsEngine when NEXT_PUBLIC_STREAMS_ENGINE=true,
   * otherwise runs the classic sliding-window pump/ack engine.
   */
  async startTransfer(onProgress?: (progress: TransferProgress) => void): Promise<void> {
    if (this.status === "transferring" || this.status === "paused") {
      logger.warn("[SENDER] Transfer already in progress, ignoring duplicate call");
      return;
    }

    this.status = "transferring";
    this.progressCallback = onProgress;
    this.startTime = Date.now();

    // Start metrics collection
    transferMetrics.startTransfer(this.transferId, this.file.size);

    // ── Feature flag: NEXT_PUBLIC_STREAMS_ENGINE ─────────────────────────────
    if (process.env.NEXT_PUBLIC_STREAMS_ENGINE === "true") {
      logger.debug("[SENDER] 🌊 STREAMS ENGINE enabled — using StreamsEngine");
      this.onLog?.("[SYS] 🌊 Streams engine active (NEXT_PUBLIC_STREAMS_ENGINE=true)");

      return new Promise<void>((resolve, reject) => {
        let isAccepted = false;

        const onData = (raw: unknown) => {
          const message = validatePeerMessage(raw);
          if (!message || message.transferId !== this.transferId) return;

          if (message.type === "file-accept" && !isAccepted) {
            logger.debug("[SENDER] Received file-accept (streams engine), starting...");
            this.onLog?.("[SYS] Received file-accept, starting stream transfer...");
            isAccepted = true;
            this.acceptedCallback?.();

            this.streamsEngine = new StreamsEngine({
              file: this.file,
              transferId: this.transferId,
              connection: this.connection,
              cryptoKey: this.cryptoKey,
              salt: this.salt,
              onProgress,
              onLog: this.onLog,
            });

            this.streamsEngine
              .run()
              .then(() => {
                this.status = "complete";
                transferMetrics.completeTransfer(this.transferId, true);
                this.connection.off("data", onData);
                resolve();
              })
              .catch((err) => {
                this.status = "failed";
                transferMetrics.completeTransfer(this.transferId, false);
                this.connection.off("data", onData);
                reject(err);
              });
          } else if (message.type === "transfer-cancel") {
            this.status = "failed";
            this.connection.off("data", onData);
            if (this.streamsEngine) this.streamsEngine.cancel();
            reject(new Error("Transfer cancelled by receiver"));
          }
        };

        this.connection.on("data", onData);
      });
    }
    // ─────────────────────────────────────────────────────────────────────────

    return new Promise((resolve, reject) => {
      this.rejectTransfer = reject;

      logger.debug("[SENDER] Setting up Turbo Mode (Sliding Window)...");
      this.onLog?.("[SYS] Setting up Turbo Mode (Sliding Window)...");

      // Listen for connection events to detect failure during transfer
      const onClose = () => {
        logger.error("[SENDER] Connection closed during transfer");
        cleanup();
        reject(new Error("Connection closed abruptly"));
      };

      const onError = (err: unknown) => {
        logger.error({ err }, "[SENDER] Connection error during transfer");
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      };

      const cleanup = () => {
        this.stopHeartbeat();
        this.connection.off("close", onClose);
        this.connection.off("error", onError);
        if (this.status === "transferring" || this.status === "paused") {
          this.status = "failed";
          // AUDIT FIX: Clear chunkRanges Map on failure to prevent memory leak
          this.chunkRanges.clear();
        }
      };

      this.connection.on("close", onClose);
      this.connection.on("error", onError);

      let transferStarted = false;

      // Sanity check
      if (this.totalChunks <= 0) {
        cleanup();
        this.sendComplete().catch((err) => logger.error({ err }, "[SENDER] sendComplete failed"));
        resolve();
        return;
      }

      // Listen for ACKs and control messages from receiver
      this.connection.on("data", (data: unknown) => {
        // FINDING-017: Validate message shape before processing
        const message = validatePeerMessage(data);
        if (!message) {
          logger.warn("[SENDER] Received invalid/unknown message, ignoring");
          return;
        }
        if (message.transferId !== this.transferId) return;

        // Wait for file-accept before sending first chunk
        if (message.type === "file-accept" && !transferStarted) {
          logger.debug("[SENDER] Received file-accept, pumping chunks...");
          this.onLog?.("[SYS] Received file-accept, pumping chunks...");
          this.onLog?.(`[NET] Starting transfer pump (Total chunks: ~${this.totalChunks})`);
          transferStarted = true;
          this.acceptedCallback?.();
          this.lastAckTimestamp = Date.now();
          this.startHeartbeat();
          this.pump();
          return;
        }

        // Handle resume-from (crash recovery): receiver already has some chunks
        if (message.type === "resume-from" && transferStarted) {
          const startChunk = (message.payload as { startChunk: number })?.startChunk;
          if (typeof startChunk === "number" && startChunk > 0 && startChunk < this.totalChunks) {
            logger.debug(
              { startChunk, previousChunk: this.currentChunk },
              "[SENDER] Resuming from chunk (receiver has prior data)"
            );
            this.currentChunk = startChunk;
            this.pump();
          }
          return;
        }

        if (message.type === "chunk-ack") {
          // Receiver confirmed chunk, slide window
          const { chunkIndex } = message.payload as { chunkIndex: number };

          logger.debug(
            {
              chunkIndex,
              activeChunks: this.activeChunks,
              bytesProcessed: this.bytesProcessed,
              windowSize: this.windowSize,
            },
            "[SENDER] Received ACK"
          );

          // Performance measurement & scaling
          const range = this.chunkRanges.get(chunkIndex);
          if (!range) {
            // Duplicate or already-processed ACK, ignore to prevent activeChunks underflow
            return;
          }

          this.activeChunks = Math.max(0, this.activeChunks - 1);
          this.lastAckTimestamp = Date.now();
          this.probeCount = 0;

          const startTime = range.startTime;
          if (startTime) {
            const rtt = Date.now() - startTime;
            this.handleAdaptiveScaling(rtt);
          }
          this.chunkRanges.delete(chunkIndex);

          if (this.status === "cancelled") return;
          if (this.status === "paused") return;

          // Completion check: All file bytes processed AND all active chunks acked
          if (this.bytesProcessed >= this.file.size && this.activeChunks <= 0) {
            // Do not finalize locally; await receiver's durable confirmation (transfer-ready)
            this.onLog?.(
              "[SYS] All chunks sent and ACKed locally. Awaiting receiver durable confirmation (transfer-ready)..."
            );
            // Flagging awaiting transfer-ready is not required; we rely on timers/probes
            // Start a finalize timeout to detect stalled finalization
            if (this.finalizeTimer) clearTimeout(this.finalizeTimer);
            this.finalizeTimer = setTimeout(() => {
              logger.warn(
                { transferId: this.transferId },
                "[SENDER] Waiting for transfer-ready timed out, sending probe"
              );
              this.sendProbe().catch(() => {});
            }, this.FINALIZE_TIMEOUT);
            return;
          }

          // Pump more chunks if window allows
          this.pump();
        } else if (message.type === "file-reject") {
          if (this.status === "cancelled" || this.status === "complete") return;
          logger.debug("[SENDER] Receiver rejected the file offer");
          this.status = "cancelled";
          this.rejectCallback?.();
          cleanup();
          reject(new Error("File offer rejected by receiver"));
        } else if (message.type === "transfer-cancel") {
          if (this.status === "cancelled" || this.status === "complete") return;
          logger.debug("[SENDER] Receiver cancelled transfer");
          this.onLog?.("[SYS] Receiver cancelled transfer.");
          this.status = "cancelled";
          this.cancelCallback?.();
          cleanup();
          reject(new Error("Transfer cancelled by receiver"));
        } else if (message.type === "transfer-pause") {
          if (this.status === "cancelled" || this.status === "complete") return;
          logger.debug("[SENDER] Receiver requested pause");
          this.onLog?.("[SYS] Receiver requested pause.");
          this.status = "paused";
          this.pauseCallback?.(true);
        } else if (message.type === "transfer-resume") {
          if (this.status === "cancelled" || this.status === "complete") return;
          logger.debug("[SENDER] Receiver requested resume");
          this.onLog?.("[SYS] Receiver requested resume. Pumping...");
          this.status = "transferring";
          this.pauseCallback?.(false);
          this.pump();
        } else if (message.type === "transfer-ready") {
          // Receiver indicates it has durably persisted all chunks (or up to payload.lastPersistedChunk)
          const payload = message.payload as {
            lastPersistedChunk?: number;
            fileHash?: string;
          } | null;
          logger.debug({ payload }, "[SENDER] Received transfer-ready from receiver");
          // Basic validation - ensure receiver persisted expected last chunk
          const last = payload?.lastPersistedChunk ?? -1;
          if (last < this.currentChunk - 1) {
            logger.warn(
              { last, expected: this.currentChunk - 1 },
              "[SENDER] transfer-ready reported incomplete persistence; continuing to wait"
            );
            return;
          }

          // If receiver returned a fileHash, validate quickly
          if (
            payload?.fileHash &&
            this.expectedFileHash &&
            payload.fileHash !== this.expectedFileHash
          ) {
            logger.error(
              { expected: this.expectedFileHash, got: payload.fileHash },
              "[SENDER] File hash mismatch on transfer-ready! Aborting"
            );
            this.sendError("File hash mismatch on transfer-ready").catch(() => {});
            cleanup();
            reject(new Error("File hash mismatch during finalization"));
            return;
          }

          // Acknowledge by sending transfer-commit to ask receiver to assemble/commit
          const commitMsg: PeerMessage = {
            type: "transfer-commit",
            transferId: this.transferId,
            payload: null,
            timestamp: Date.now(),
          };
          this.safeSend(commitMsg).catch((err) =>
            logger.error({ err }, "[SENDER] Failed to send transfer-commit")
          );
          this.onLog?.("[SYS] Sent transfer-commit to receiver, awaiting transfer-complete...");
          return;
        } else if (message.type === "transfer-complete") {
          const payload = message.payload as { fileHash?: string } | null;
          // Validate final hash if present
          if (
            payload?.fileHash &&
            this.expectedFileHash &&
            payload.fileHash !== this.expectedFileHash
          ) {
            logger.error(
              { expected: this.expectedFileHash, got: payload.fileHash },
              "[SENDER] File hash mismatch on transfer-complete! Marking as failed"
            );
            cleanup();
            transferMetrics.completeTransfer(this.transferId, false);
            // Emit event for failed completion
            eventBus.dispatchEvent({
              type: "TRANSFER_COMPLETE",
              transferId: this.transferId,
              fileHash: payload.fileHash,
              success: false,
            });
            reject(new Error("File hash mismatch at completion"));
            return;
          }

          // Successful completion
          cleanup();
          transferMetrics.completeTransfer(this.transferId, true);
          this.status = "complete";
          logger.debug("[SENDER] Transfer completed by receiver confirmation");
          // Emit deterministic TRANSFER_COMPLETE event
          eventBus.dispatchEvent({
            type: "TRANSFER_COMPLETE",
            transferId: this.transferId,
            fileHash: payload?.fileHash,
            success: true,
          });
          resolve();
          return;
        }
      });

      logger.debug("[SENDER] Waiting for receiver to accept...");
    });
  }

  /**
   * Pump chunks until window is full or buffer is saturated
   */
  private pump(): void {
    if (this.status === "cancelled" || this.status === "paused") return;

    // While we have chunks left AND window has space
    while (this.bytesProcessed < this.file.size && this.activeChunks < this.windowSize) {
      // Check backpressure — stop pushing if the WebRTC DataChannel buffer is saturated.
      // PeerJS exposes dataChannel/._dc on DataConnection at runtime; we use our helper.
      const rawChannel = this.getRawDataChannel();
      const bufferedAmount = rawChannel?.bufferedAmount ?? 0;

      if (bufferedAmount > MAX_BUFFERED_AMOUNT) {
        // Apply immediate backpressure and scale down window
        this.onLog?.(
          `[WARN] [NET] Buffer saturated (${(bufferedAmount / 1024).toFixed(0)}KB). Applying backpressure...`
        );
        if (this.windowSize > 4) {
          this.windowSize = Math.max(4, Math.floor(this.windowSize / 2));
        }
        break;
      }

      // Proactive throttling: slow down if nearing high watermark
      if (bufferedAmount > BUFFER_HIGH_WATERMARK) {
        if (this.windowSize > 4) {
          this.windowSize = Math.max(4, this.windowSize - 1);
        }
        break;
      }

      this.sendNextChunk();
    }
  }

  /**
   * Read and send the next chunk
   */
  private async sendNextChunk(): Promise<void> {
    if (this.status === "cancelled") return;

    // Capture current index before incrementing
    const chunkIndex = this.currentChunk;
    const start = this.bytesProcessed;
    const end = Math.min(start + this.chunkSize, this.file.size);

    this.currentChunk++;
    this.activeChunks++;
    this.bytesProcessed = end;
    this.chunkRanges.set(chunkIndex, { start, end, startTime: Date.now() });

    let arrayBuffer: ArrayBuffer;
    try {
      // FINDING-030: Use blob.arrayBuffer() instead of FileReader.
      // Modern async/await API — no callbacks, no intermediate copies.
      arrayBuffer = await this.file.slice(start, end).arrayBuffer();
    } catch (e) {
      logger.error({ e, chunkIndex }, "[SENDER] File read error");
      this.onLog?.(`[ERR] [FS] File read error at chunk ${chunkIndex}.`);
      this.sendError("File read error").catch((err) =>
        logger.error({ err }, "[SENDER] sendError failed")
      );
      this.rejectTransfer?.(new Error("File read error"));
      return;
    }

    if ((this.status as string) === "cancelled") return;

    // AUDIT FIX: Check data channel state after async read to avoid TOCTOU gap
    const rawChannel = this.getRawDataChannel();
    if (rawChannel?.readyState !== "open") {
      logger.warn(
        { chunkIndex, readyState: rawChannel?.readyState },
        "[SENDER] Data channel closed during chunk read"
      );
      this.onLog?.(`[WARN] [NET] Data channel closed during chunk ${chunkIndex} read`);
      this.sendError("Connection closed").catch((err) =>
        logger.error({ err }, "[SENDER] sendError failed")
      );
      this.rejectTransfer?.(new Error("Connection closed during transfer"));
      return;
    }

    // Encrypt if key is present
    if (this.cryptoKey) {
      try {
        arrayBuffer = await encryptChunk(arrayBuffer, this.cryptoKey, this.salt);
      } catch (e) {
        logger.error({ e }, "[SENDER] Encryption failed for chunk " + chunkIndex);
        this.onLog?.(`[ERR] [SEC] Encryption failed for chunk ${chunkIndex}.`);
        this.sendError("Encryption failed");
        this.rejectTransfer?.(new Error("Encryption failed"));
        return;
      }
    }

    this.sendChunk(arrayBuffer, chunkIndex, start);

    // Update metrics
    transferMetrics.updateProgress(this.transferId, this.bytesSent, arrayBuffer.byteLength);
  }

  /**
   * Send binary chunk over DataChannel
   */
  private sendChunk(data: ArrayBuffer, chunkIndex: number, offset: number): void {
    const chunkMessage: PeerMessage<ChunkPayload> = {
      type: "chunk",
      transferId: this.transferId,
      payload: {
        chunkIndex: chunkIndex,
        data,
        offset,
        chunkSize: this.chunkSize,
        windowSize: this.windowSize,
      },
      timestamp: Date.now(),
    };

    // Update the range with the actual send time to get a clean RTT!
    const range = this.chunkRanges.get(chunkIndex);
    if (range) {
      range.startTime = Date.now();
    }

    this.safeSend(chunkMessage).catch((err) => {
      logger.error({ err }, "[SENDER] Failed to send chunk");
      this.sendError("Chunk transmission failed");
      this.rejectTransfer?.(new Error("Chunk transmission failed"));
    });

    // Track bytes read from source file, or bytes sent?
    // Using payload size (which might include IV/Tag overhead) gives 'network progress'.
    // Using file slice size gives 'file progress'.
    // `data.byteLength` includes Overhead.
    // Let's us `data.byteLength` for now as it represents actual transfer.
    this.bytesSent += data.byteLength;

    // Log progress periodically
    const percentage = Math.min((this.bytesSent / this.file.size) * 100, 100);

    // Update progress callback
    if (this.progressCallback) {
      const elapsedTime = Math.max(1, Date.now() - this.startTime);
      const speed = this.bytesSent / (elapsedTime / 1000); // bytes per second
      const timeRemaining = speed > 0 ? (this.file.size - this.bytesSent) / speed : 0;

      this.progressCallback({
        transferId: this.transferId,
        bytesTransferred: this.bytesSent,
        totalBytes: this.file.size,
        percentage,
        speed,
        timeRemaining,
        chunkSize: this.chunkSize,
        windowSize: this.windowSize,
      });
    }
  }

  /**
   * Send transfer complete message
   */
  private async sendComplete(): Promise<void> {
    const completeMessage: PeerMessage = {
      type: "transfer-complete",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };

    await this.safeSend(completeMessage);
    this.status = "complete";
    logger.debug("[SENDER] Transfer complete!");
  }

  /**
   * Send error message
   */
  private async sendError(error: string): Promise<void> {
    const errorMessage: PeerMessage = {
      type: "transfer-error",
      transferId: this.transferId,
      payload: { error },
      timestamp: Date.now(),
    };

    await this.safeSend(errorMessage);
  }

  /**
   * Defensive message sending wrapper
   */
  private async safeSend(message: unknown): Promise<void> {
    if (this.status === "cancelled") return;

    // Wait for connection to be ready if it's not open yet
    if (!this.connection.open) {
      logger.warn("[SENDER] Connection not open. Waiting for ready state...");
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("Timeout waiting for connection to open")),
          5000
        );

        const onOpen = () => {
          clearTimeout(timeout);
          resolve();
        };

        this.connection.once("open", onOpen);

        // If it was already closed, reject immediately
        // Use type assertion to access internal properties
        const conn = this.connection as unknown as { _disconnected: boolean; _closed: boolean };
        if (conn._disconnected || conn._closed) {
          clearTimeout(timeout);
          this.connection.off("open", onOpen);
          reject(new Error("Connection is closed"));
        }
      });
    }

    try {
      this.connection.send(message);
    } catch (err: unknown) {
      const rawChannel = this.getRawDataChannel();
      logger.error({ readyState: rawChannel?.readyState, err }, "[SENDER] Send failed");

      // If it's a "not open" error despite the check, wait a tick and retry once
      const errMsg = err instanceof Error ? err.message : String(err);
      if (errMsg.includes("not open")) {
        logger.debug("[SENDER] Retrying send after tick...");
        await new Promise((r) => setTimeout(r, 100));

        if ((this.status as string) === "cancelled") return;
        const retryConn = this.connection as unknown as {
          _disconnected: boolean;
          _closed: boolean;
        };
        if (retryConn._disconnected || retryConn._closed) {
          logger.warn("[SENDER] Connection permanently closed, abandoning retry.");
          return;
        }

        try {
          this.connection.send(message);
        } catch (retryErr) {
          logger.error({ retryErr }, "[SENDER] Retry also failed");
          throw retryErr;
        }
      } else {
        throw err;
      }
    }
  }

  /**
   * Cancel transfer - notify receiver and stop
   */
  async cancel(): Promise<void> {
    if (this.status === "cancelled" || this.status === "complete") return;
    // Stop the pump loop immediately so no more chunks are sent
    this.status = "paused";

    if (this.streamsEngine) {
      this.streamsEngine.cancel();
    }

    // Record cancellation in metrics
    transferMetrics.completeTransfer(this.transferId, false);

    // Send the cancel message BEFORE setting status to cancelled,
    // because safeSend() short-circuits if status is already "cancelled".
    const cancelMessage: PeerMessage = {
      type: "transfer-cancel",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    try {
      await this.safeSend(cancelMessage);
    } catch (e) {
      logger.warn({ e }, "[SENDER] Failed to send cancel message");
    }

    // AUDIT FIX: Clear chunkRanges Map to prevent memory leak
    this.chunkRanges.clear();

    this.status = "cancelled";
    this.cancelCallback?.();
    this.rejectTransfer?.(new Error("Transfer cancelled by sender"));
  }

  /**
   * Pause transfer - stop sending chunks
   */
  async pause(): Promise<void> {
    if (this.status === "paused" || this.status === "cancelled") return;
    this.status = "paused";

    if (this.streamsEngine) {
      this.streamsEngine.pause();
    }

    transferMetrics.recordPause(this.transferId);
    const pauseMessage: PeerMessage = {
      type: "transfer-pause",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    await this.safeSend(pauseMessage);
    logger.debug("[SENDER] Transfer paused");
  }

  /**
   * Resume transfer - continue sending chunks
   */
  async resume(): Promise<void> {
    if (this.status !== "paused") return;
    this.status = "transferring";

    if (this.streamsEngine) {
      this.streamsEngine.resume();
    }

    transferMetrics.recordResume(this.transferId);
    const resumeMessage: PeerMessage = {
      type: "transfer-resume",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    await this.safeSend(resumeMessage);
    logger.debug("[SENDER] Transfer resumed, pumping...");
    if (!this.streamsEngine) {
      this.pump();
    }
  }

  /**
   * Check if transfer is paused
   */
  getStatus(): TransferStatus {
    return this.status;
  }

  /**
   * Register cancel callback
   */
  onCancel(callback: () => void): void {
    this.cancelCallback = callback;
  }

  /**
   * Register pause state change callback
   */
  onPauseChange(callback: (paused: boolean) => void): void {
    this.pauseCallback = callback;
  }

  /**
   * Register rejection callback (receiver declined the file)
   */
  onReject(callback: () => void): void {
    this.rejectCallback = callback;
  }

  /**
   * Register acceptance callback (receiver accepted the offer)
   */
  onAccepted(callback: () => void): void {
    this.acceptedCallback = callback;
  }

  /**
   * Get current chunk index (for resumption info)
   */
  getCurrentChunk(): number {
    return this.currentChunk;
  }

  /**
   * Get total chunks
   */
  getTotalChunks(): number {
    return this.totalChunks;
  }

  /**
   * Get transfer ID
   */
  getTransferId(): string {
    return this.transferId;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.probeTimer = setInterval(() => {
      if (this.status !== "transferring" || this.activeChunks === 0) return;

      const now = Date.now();
      if (now - this.lastAckTimestamp > this.PROBE_INTERVAL) {
        this.sendProbe();
      }
    }, 1000);
  }

  private stopHeartbeat(): void {
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
  }

  private async sendProbe(): Promise<void> {
    if (this.probeCount >= this.MAX_PROBES) {
      logger.error(
        { transferId: this.transferId, probes: this.probeCount },
        "[SENDER] Transfer stalled. Max probes reached."
      );
      this.onLog?.("[ERR] [NET] Transfer stalled. Max probes (5) reached.");
      this.sendError("Transfer stalled (connection lost)").catch(() => {});
      this.rejectTransfer?.(new Error("Transfer stalled"));
      this.cancel();
      return;
    }

    this.probeCount++;
    // Re-send the oldest un-acked chunk as a probe
    // Since chunkRanges tracks in-flight chunks, the first key is the oldest
    const probeIndex = this.chunkRanges.keys().next().value;
    if (probeIndex === undefined) return;

    // Scaling down on probe (potential lost packet/congestion)
    if (this.chunkSize > MIN_CHUNK_SIZE) {
      this.chunkSize = Math.max(MIN_CHUNK_SIZE, this.chunkSize / 2);
      this.windowSize = INITIAL_WINDOW_SIZE; // Reset window to be safe
      logger.warn(
        { newChunkSize: this.chunkSize },
        "[SENDER] Scaling down chunk size due to probe (latency/congestion)"
      );
      this.onLog?.("[WARN] [NET] Scaling down chunk size due to probe (latency/congestion).");
    }

    // Probes now use the EXACT byte ranges stored when the chunk was first sent.
    // This handles variable chunk sizes perfectly.
    const range = this.chunkRanges.get(probeIndex);
    if (!range) {
      logger.warn({ probeIndex }, "[SENDER] Probe range not found, skipping");
      return;
    }

    const { start, end } = range;

    try {
      let arrayBuffer = await this.file.slice(start, end).arrayBuffer();
      if (this.cryptoKey) {
        arrayBuffer = await encryptChunk(arrayBuffer, this.cryptoKey, this.salt);
      }

      const probeMessage: PeerMessage<ChunkPayload> = {
        type: "chunk-probe",
        transferId: this.transferId,
        payload: {
          chunkIndex: probeIndex,
          data: arrayBuffer,
          offset: start,
          chunkSize: this.chunkSize,
          windowSize: this.windowSize,
        },
        timestamp: Date.now(),
      };

      logger.warn(
        {
          transferId: this.transferId,
          probeIndex,
          start,
          end,
          probeCount: this.probeCount,
          activeChunks: this.activeChunks,
        },
        "[SENDER] Sending chunk-probe (ACK delayed)"
      );
      this.onLog?.(
        `[WARN] [NET] ACK delayed. Sending chunk-probe for index ${probeIndex} (Bytes: ${start}-${end})...`
      );

      await this.safeSend(probeMessage);
    } catch (err) {
      logger.error({ err, probeIndex }, "[SENDER] Probe failed");
    }
  }

  /**
   * Adaptive Scaling Logic
   */
  private handleAdaptiveScaling(rtt: number): void {
    if (rtt < RTT_THRESHOLD_FAST) {
      this.fastAckCount++;
      // Proactive check: only scale up if buffer is healthy (low watermark)
      const rawChannel = this.getRawDataChannel();
      const bufferedAmount = rawChannel?.bufferedAmount ?? 0;

      if (
        this.fastAckCount >= CONSECUTIVE_FAST_ACKS &&
        this.chunkSize < MAX_CHUNK_SIZE &&
        bufferedAmount < BUFFER_LOW_WATERMARK
      ) {
        this.chunkSize = Math.min(MAX_CHUNK_SIZE, this.chunkSize * 2);
        // Larger chunks benefit from smaller windows to reduce SCTP head-of-line blocking
        this.windowSize = Math.max(
          4,
          Math.floor(INITIAL_WINDOW_SIZE / (this.chunkSize / MIN_CHUNK_SIZE))
        );
        this.fastAckCount = 0;
        logger.debug(
          { rtt, bufferedAmount, newChunkSize: this.chunkSize, newWindowSize: this.windowSize },
          "[SENDER] 🚀 Scaling up chunk size (High Bandwidth detected)"
        );
        this.onLog?.(
          `[NET] 🚀 High Bandwidth detected (RTT: ${rtt}ms). Scaling up: ${this.chunkSize / 1024}KB, Window: ${this.windowSize}`
        );
      }
    } else if (rtt > RTT_THRESHOLD_SLOW) {
      this.fastAckCount = 0;
      if (this.chunkSize > MIN_CHUNK_SIZE) {
        this.chunkSize = Math.max(MIN_CHUNK_SIZE, this.chunkSize / 2);
        this.windowSize = INITIAL_WINDOW_SIZE;
        logger.warn(
          { rtt, newChunkSize: this.chunkSize },
          "[SENDER] 🐌 Scaling down chunk size (High Latency detected)"
        );
        this.onLog?.(
          `[WARN] [NET] 🐌 High Latency detected (RTT: ${rtt}ms). Scaling down: ${this.chunkSize / 1024}KB, Window: ${this.windowSize}`
        );
      }
    } else {
      // Moderate speed, reset fast counter but keep size
      this.fastAckCount = 0;
    }
  }
}
