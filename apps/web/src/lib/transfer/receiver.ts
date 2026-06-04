import type { DataConnection } from "peerjs";
import type { PeerMessage, FileOfferPayload, ChunkPayload, TransferProgress } from "@repo/types";
import type { FileChunk } from "@repo/types";
import {
  addChunk,
  assembleFileFromCursor,
  clearTransfer,
  addFile,
  getLastReceivedChunkIndex,
} from "@/lib/storage/db";
import { logger } from "@repo/utils";
import {
  base64ToArrayBuffer,
  arrayBufferToBase64,
  deriveKey,
  decryptChunk,
} from "@/lib/utils/crypto";
import type { TransferStatus } from "@/lib/hooks/use-transfer-state";

const INITIAL_CHUNK_SIZE = 64 * 1024; // Must match sender's initial CHUNK_SIZE

export class FileReceiver {
  private transferId: string = "";
  private storageId: string | null = null;
  private filename: string = "";
  private fileSize: number = 0;
  private fileType: string = "";
  private totalChunks: number = 0;
  private receivedChunks: number = 0;
  private bytesReceived: number = 0;
  private startTime: number = 0;
  private connection: DataConnection | null = null;
  private status: TransferStatus = "idle";
  private progressCallback?: (progress: TransferProgress) => void;
  private completeCallback?: (blob: Blob | undefined, filename: string) => void;
  private cancelCallback?: () => void;
  private pauseCallback?: (paused: boolean) => void;
  private errorCallback?: (error: Error | string) => void;
  private cleanupCallback?: (cleared: number, total: number) => void;
  private resumeFromChunk: number = 0; // For crash recovery
  private processedChunkIndexes: Set<number> = new Set();
  private inflightChunkIndexes: Set<number> = new Set();
  private isAssembling: boolean = false;
  private isPreparingFinalize: boolean = false;
  private pendingFinalBlob?: Blob;
  private pendingFinalHash?: string;
  private writableStream?: FileSystemWritableFileStream;
  private fileHandle?: FileSystemFileHandle;

  // Encryption state
  private isEncrypted: boolean = false;
  private salt?: Uint8Array;
  private cryptoKey?: Uint8Array;
  private onLog?: (msg: string) => void;

  /**
   * Set log subscriber
   */
  setOnLog(callback: (msg: string) => void): void {
    this.onLog = callback;
  }

  /**
   * Prepare finalization: wait for inflight writes, assemble final blob, compute SHA-256,
   * and notify sender with `transfer-ready` containing last persisted chunk and fileHash.
   */
  private async prepareFinalize(): Promise<void> {
    if (this.isPreparingFinalize || this.status === "complete") return;
    this.isPreparingFinalize = true;
    try {
      // Wait for in-flight writes to finish (bounded wait)
      const start = Date.now();
      const MAX_WAIT = 5000; // ms
      while (this.inflightChunkIndexes.size > 0 && Date.now() - start < MAX_WAIT) {
        await new Promise((r) => setTimeout(r, 50));
      }

      if (this.inflightChunkIndexes.size > 0) {
        logger.warn(
          { inflight: [...this.inflightChunkIndexes] },
          "[RECEIVER] Inflight writes still present at finalize timeout"
        );
      }

      // Assemble final blob from IDB (or throw for streaming case)
      let finalBlob: Blob | undefined;
      if (this.writableStream) {
        // For direct-to-disk streaming, close the stream and do not reassemble from IDB
        this.onLog?.("[FS] Closing writable stream for finalization...");
        try {
          await this.writableStream.close();
        } catch (e) {
          logger.warn({ e }, "[RECEIVER] writableStream.close() failed during finalize");
        }
        this.writableStream = undefined;
        // We cannot reconstruct blob easily for streaming; set finalBlob undefined
      } else {
        this.onLog?.("[FS] Assembling final blob from IDB for finalize...");
        finalBlob = await assembleFileFromCursor(this.transferId, this.fileType);
      }

      // Compute SHA-256 if we have a blob
      let fileHash: string | undefined;
      if (finalBlob) {
        try {
          const ab = await finalBlob.arrayBuffer();
          const digest = await crypto.subtle.digest("SHA-256", ab);
          // digest is ArrayBuffer -> convert to Uint8Array for helper
          fileHash = arrayBufferToBase64(new Uint8Array(digest));
          this.pendingFinalBlob = finalBlob;
          this.pendingFinalHash = fileHash;
          logger.debug({ fileHash: fileHash?.slice(0, 8) }, "[RECEIVER] Final blob hash computed");
        } catch (e) {
          logger.error({ e }, "[RECEIVER] Failed to compute final blob hash");
        }
      }

      // Notify sender that we have durably persisted the chunks (and provide hash if available)
      if (!this.connection) {
        logger.warn("[RECEIVER] No connection available to send transfer-ready");
        return;
      }

      // Determine the actual last persisted chunk index from IDB rather than assuming
      // full contiguous arrival. This helps the sender make a safer commit decision.
      let lastPersisted = -1;
      try {
        lastPersisted = await getLastReceivedChunkIndex(this.transferId);
      } catch (e) {
        logger.warn({ e }, "[RECEIVER] Failed to query last persisted chunk index");
      }

      logger.debug(
        {
          inflight: this.inflightChunkIndexes.size,
          processed: this.processedChunkIndexes.size,
          lastPersisted,
        },
        "[RECEIVER] Finalize state summary"
      );

      const readyMsg: PeerMessage = {
        type: "transfer-ready",
        transferId: this.transferId,
        payload: { lastPersistedChunk: lastPersisted, fileHash },
        timestamp: Date.now(),
      };

      this.connection.send(readyMsg);
      logger.debug({ lastPersisted }, "[RECEIVER] Sent transfer-ready to sender");
      this.onLog?.("[NET] Sent transfer-ready to sender (durable persistence confirmed)");
      // Emit deterministic event for transfer-ready
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      import("../events/event-bus").then(({ default: eventBus }) => {
        eventBus.dispatchEvent({
          type: "TRANSFER_READY",
          transferId: this.transferId,
          lastPersistedChunk: lastPersisted,
          fileHash,
        });
      });
    } finally {
      this.isPreparingFinalize = false;
    }
  }

  /**
   * Commit a previously prepared final blob, persist it (addFile), clear transfer, and send transfer-complete
   */
  private async commitFinalize(): Promise<void> {
    if (this.status === "complete") return;
    this.isAssembling = true;
    try {
      let finalBlob = this.pendingFinalBlob;
      // If we don't have a pending blob (streaming case or missed prepare), assemble now
      if (!finalBlob && !this.writableStream) {
        this.onLog?.("[FS] Assembling final blob from IDB for commit...");
        finalBlob = await assembleFileFromCursor(this.transferId, this.fileType);
      }

      // Save completed file to IDB if we have a blob
      if (finalBlob) {
        try {
          const saveId = this.storageId || this.transferId;
          await addFile(saveId, this.fileType, finalBlob);
          logger.debug({ saveId }, "[RECEIVER] Saved completed file to IndexedDB (commit)");
        } catch (e) {
          logger.error({ e }, "[RECEIVER] Failed to save completed file during commit");
        }
      }

      this.status = "complete";

      // Notify caller
      if (this.completeCallback) {
        this.completeCallback(finalBlob, this.filename);
      }

      // Clear chunks from IDB
      await clearTransfer(
        this.transferId,
        (cleared, total) => {
          this.cleanupCallback?.(cleared, total);
        },
        this.onLog
      );

      // Send transfer-complete to sender, include fileHash if available
      const completeMsg: PeerMessage = {
        type: "transfer-complete",
        transferId: this.transferId,
        payload: { fileHash: this.pendingFinalHash },
        timestamp: Date.now(),
      };
      if (this.connection) this.connection.send(completeMsg);
      logger.debug("[RECEIVER] Sent transfer-complete to sender");
      // Emit deterministic TRANSFER_COMPLETE event
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      import("../events/event-bus").then(({ default: eventBus }) => {
        eventBus.dispatchEvent({
          type: "TRANSFER_COMPLETE",
          transferId: this.transferId,
          fileHash: this.pendingFinalHash,
        });
      });
    } catch (err) {
      logger.error({ err }, "[RECEIVER] commitFinalize failed");
    } finally {
      this.isAssembling = false;
      this.pendingFinalBlob = undefined;
      this.pendingFinalHash = undefined;
    }
  }

  /**
   * Set the ID to use for storage (overriding the P2P transfer ID)
   */
  setStorageId(id: string): void {
    this.storageId = id;
  }

  /**
   * Set the connection to send ACKs back
   */
  setConnection(connection: DataConnection): void {
    this.connection = connection;
  }

  /**
   * Set writable stream and file handle for Direct-to-Disk (Item #1)
   */
  setWritableStream(stream: FileSystemWritableFileStream, handle?: FileSystemFileHandle): void {
    this.writableStream = stream;
    this.fileHandle = handle;
    logger.debug("[RECEIVER] Direct-to-Disk streaming enabled");
    this.onLog?.("[SYS] Direct-to-Disk streaming enabled. Writing directly to file.");
  }

  /**
   * Register error callback
   */
  onError(callback: (error: Error | string) => void): void {
    this.errorCallback = callback;
  }

  /**
   * Handle incoming file offer
   */
  async handleOffer(message: PeerMessage<FileOfferPayload>): Promise<void> {
    this.transferId = message.transferId;
    this.filename = message.payload.filename;
    this.fileSize = message.payload.fileSize;
    this.fileType = message.payload.fileType;
    this.totalChunks = message.payload.totalChunks;

    this.onLog?.(`[SYS] Incoming FILE-OFFER: ${this.filename} (${this.fileSize} bytes)`);

    // Set storage ID from payload if present (for history/persistence)
    if (message.payload.dbTransferId) {
      this.storageId = message.payload.dbTransferId;
    }

    // Encryption metadata
    this.isEncrypted = !!message.payload.isEncrypted;

    if (this.isEncrypted && message.payload.salt) {
      this.salt = base64ToArrayBuffer(message.payload.salt);
      logger.debug(
        {
          saltLength: this.salt.length,
          saltBase64: message.payload.salt,
          saltFirst4Bytes: Array.from(this.salt.slice(0, 4)),
        },
        "[RECEIVER] 🔒 File is encrypted, salt received"
      );
      this.onLog?.("[SEC] 🔒 File is encrypted, salt received.");
    }

    this.startTime = Date.now();
    this.receivedChunks = 0;
    this.bytesReceived = 0;
    this.resumeFromChunk = 0;
    this.processedChunkIndexes.clear();
    this.inflightChunkIndexes.clear();
    this.isAssembling = false;

    // Check IDB for previously received chunks (crash recovery)
    this.onLog?.("[DB] Scanning IndexedDB for partial transfer data...");
    try {
      const lastIndex = await getLastReceivedChunkIndex(this.transferId);
      if (lastIndex >= 0) {
        this.receivedChunks = lastIndex + 1;
        this.bytesReceived = Math.min(this.receivedChunks * INITIAL_CHUNK_SIZE, this.fileSize);
        this.resumeFromChunk = lastIndex + 1;
        for (let i = 0; i <= lastIndex; i++) {
          this.processedChunkIndexes.add(i);
        }
        logger.debug(
          {
            transferId: this.transferId,
            resumeFrom: this.resumeFromChunk,
            existingChunks: this.receivedChunks,
          },
          "[RECEIVER] Found existing chunks in IDB, will resume"
        );
        this.onLog?.(
          `[DB] Found existing chunks in IDB. Resuming from chunk ${this.resumeFromChunk}.`
        );
      }
    } catch (err) {
      logger.warn({ err }, "[RECEIVER] Failed to check for existing chunks, starting fresh");
    }

    logger.debug(
      {
        transferId: this.transferId,
        storageId: this.storageId,
        filename: this.filename,
        totalChunks: this.totalChunks,
        isEncrypted: this.isEncrypted,
        resumeFrom: this.resumeFromChunk,
      },
      "[RECEIVER] handleOffer"
    );
  }

  /**
   * Compute/Derive the key. This should be called after user inputs password.
   */
  async processPassword(password: string): Promise<void> {
    if (!this.isEncrypted || !this.salt) return;
    try {
      this.cryptoKey = await deriveKey(password, this.salt);
      logger.debug("[RECEIVER] 🔑 Key derived successfully");
      this.onLog?.("[SEC] 🔑 Key derived successfully.");
    } catch (e) {
      logger.error({ e }, "[RECEIVER] Failed to derive key");
      throw new Error("Failed to derive encryption key");
    }
  }

  /**
   * Handle incoming chunk - store it and send ACK
   */
  async handleChunk(message: PeerMessage<ChunkPayload>): Promise<void> {
    if (this.status === "cancelled" || this.status === "complete") return;

    const { chunkIndex, data, offset } = message.payload;
    const isProbe = message.type === "chunk-probe";

    // IDEMPOTENCY CHECK: If we already persisted this chunk, ACK and skip.
    if (chunkIndex < this.resumeFromChunk || this.processedChunkIndexes.has(chunkIndex)) {
      if (isProbe) {
        logger.debug(
          { chunkIndex },
          "[RECEIVER] Received probe for already-processed chunk, re-ACKing"
        );
        this.onLog?.(
          `[NET] Received duplicate probe for chunk ${chunkIndex}. Re-ACKing to prevent deadlock.`
        );
      }
      this.sendAck(chunkIndex);
      return;
    }

    // If a duplicate chunk arrives while the original is being processed, ignore it.
    // The original path will ACK after durable storage succeeds.
    if (this.inflightChunkIndexes.has(chunkIndex)) {
      if (isProbe) {
        this.onLog?.(`[NET] Probe for in-flight chunk ${chunkIndex} received. Awaiting write...`);
      }
      return;
    }
    this.inflightChunkIndexes.add(chunkIndex);

    let chunkData = data;

    try {
      logger.debug({ chunkIndex, offset, isProbe }, "[RECEIVER] handleChunk enter");
      // Decrypt if encrypted
      if (this.isEncrypted) {
        if (!this.cryptoKey) {
          logger.error("[RECEIVER] Received chunk but no key available!");
          return;
        }

        try {
          chunkData = await decryptChunk(data, this.cryptoKey, this.salt);
          logger.debug(
            { chunkIndex, decryptedBytes: chunkData.byteLength },
            "[RECEIVER] Decryption succeeded"
          );
        } catch (e) {
          logger.error({ chunkIndex, e }, "[RECEIVER] Decryption failed! Wrong password?");
          this.onLog?.("[ERR] [SEC] Decryption failed! Incorrect password or corrupted data.");

          if (this.errorCallback) {
            this.errorCallback("DECRYPTION_FAILED");
          }

          this.cancel();
          return;
        }
      }

      try {
        if (this.writableStream) {
          // Direct-to-Disk: Write directly to the file at the specific offset
          await this.writableStream.write({
            type: "write",
            position: offset,
            data: chunkData,
          });
          logger.debug(
            { chunkIndex, offset, written: chunkData.byteLength },
            "[RECEIVER] Wrote chunk to stream"
          );
        } else {
          // Fallback or Dual-Write: Store chunk to IndexedDB
          const chunk: FileChunk = {
            transferId: this.transferId,
            chunkIndex,
            data: new Blob([chunkData]),
            timestamp: Date.now(),
          };
          await addChunk(chunk);
          // Diagnostic: confirm durable persistence before ACK
          logger.debug({ chunkIndex }, "[RECEIVER] addChunk committed to IDB");
          this.onLog?.(`[DB] Chunk ${chunkIndex} persisted to IndexedDB`);
          // Dispatch deterministic event for persisted chunk
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          import("../events/event-bus").then(({ default: eventBus }) => {
            eventBus.dispatchEvent({
              type: "CHUNK_PERSISTED",
              transferId: this.transferId,
              chunkIndex,
              bytesPersisted: chunkData.byteLength ?? null,
            });
          });
        }
      } catch (error) {
        logger.error({ chunkIndex, error }, "[RECEIVER] Write failed");
        this.onLog?.(`[WARN] [FS] Write failed for chunk ${chunkIndex}.`);
        // Notify sender of failure
        if (this.connection) {
          const errorMsg: PeerMessage = {
            type: "transfer-error",
            transferId: this.transferId,
            payload: { message: "Disk write failed" },
            timestamp: Date.now(),
          };
          this.connection.send(errorMsg);
        }
        this.cancel();
        return;
      }

      this.processedChunkIndexes.add(chunkIndex);
      this.receivedChunks++;
      this.bytesReceived += chunkData.byteLength; // Track decrypted size

      // Only advance resumeFromChunk when we have contiguous chunks.
      while (this.processedChunkIndexes.has(this.resumeFromChunk)) {
        this.resumeFromChunk++;
      }

      // Log progress every 10%
      const percentage = (this.bytesReceived / this.fileSize) * 100;
      if (this.receivedChunks % Math.ceil(this.totalChunks / 10) === 0) {
        logger.debug(
          {
            percentage: percentage.toFixed(0),
            chunk: this.receivedChunks,
            total: this.totalChunks,
          },
          "[RECEIVER] Progress"
        );
      }

      // Update progress callback
      if (this.progressCallback) {
        const elapsedTime = Math.max(1, Date.now() - this.startTime);
        const speed = this.bytesReceived / (elapsedTime / 1000);
        const timeRemaining = (this.fileSize - this.bytesReceived) / speed;

        this.progressCallback({
          transferId: this.transferId,
          bytesTransferred: this.bytesReceived,
          totalBytes: this.fileSize,
          percentage,
          speed,
          timeRemaining,
          chunkSize: (message.payload as ChunkPayload).chunkSize,
          windowSize: (message.payload as ChunkPayload).windowSize,
        });
      }

      // CRITICAL: Send ACK back to sender AFTER storing chunk
      logger.debug({ chunkIndex, resumeFrom: this.resumeFromChunk }, "[RECEIVER] Sending ACK");
      this.sendAck(chunkIndex);

      // Check if transfer is complete via byte count (Safety)
      if (this.bytesReceived >= this.fileSize) {
        logger.debug("[RECEIVER] All bytes received via count, preparing finalization...");
        this.onLog?.("[FS] All bytes received via count. Preparing finalization...");
        // Prepare finalization: wait for inflight writes, compute final blob & hash, send transfer-ready
        this.prepareFinalize().catch((err) =>
          logger.error({ err }, "[RECEIVER] prepareFinalize failed")
        );
      }
    } finally {
      this.inflightChunkIndexes.delete(chunkIndex);
    }
  }

  /**
   * Send acknowledgment back to sender
   */
  private sendAck(chunkIndex: number): void {
    if (!this.connection) {
      logger.warn("[RECEIVER] No connection to send ACK!");
      return;
    }

    // Log ACK sparingly to avoid flooding console
    if (chunkIndex % 100 === 0) {
      logger.debug({ chunkIndex }, "[RECEIVER] ACK batch");
    }

    const ackMessage: PeerMessage = {
      type: "chunk-ack",
      transferId: this.transferId,
      payload: { chunkIndex },
      timestamp: Date.now(),
    };

    this.connection.send(ackMessage);
  }

  /**
   * Assemble file from IndexedDB chunks
   */
  public async assembleFile(): Promise<void> {
    // Legacy single-step assemble retained for compatibility.
    if (this.isAssembling || this.status === "complete") return;

    this.isAssembling = true;
    try {
      logger.debug("[RECEIVER] assembleFile: Finalizing transfer (legacy path)...");

      let finalBlob: Blob | undefined;

      if (this.writableStream) {
        this.onLog?.("[FS] Closing file stream...");
        await this.writableStream.close();
        this.writableStream = undefined;
        this.onLog?.("[FS] Direct-to-Disk stream finalized.");
      } else {
        this.onLog?.("[FS] Assembling chunks from IDB cursor stream...");
        finalBlob = await assembleFileFromCursor(this.transferId, this.fileType);
        logger.debug(
          { size: finalBlob.size },
          "[RECEIVER] assembleFile: Final blob constructed in memory"
        );
        this.onLog?.(`[FS] Final Blob constructed in memory: ${finalBlob.size} bytes.`);
      }

      this.status = "complete";

      // Store the completed file blob to IndexedDB (Only for non-streaming)
      if (finalBlob) {
        try {
          const saveId = this.storageId || this.transferId;
          await addFile(saveId, this.fileType, finalBlob);
          logger.debug({ saveId }, "[RECEIVER] Saved completed file to IndexedDB");
          this.onLog?.("[DB] Saved completed file to persistent storage.");
        } catch (e) {
          logger.error({ error: e }, "[RECEIVER] Failed to save completed file");
        }
      }

      // Callback with completed file/blob
      if (this.completeCallback) {
        logger.debug("[RECEIVER] Calling completeCallback");
        this.completeCallback(finalBlob, this.filename);
      } else {
        logger.warn("[RECEIVER] No completeCallback set!");
      }

      // Clear chunks from IndexedDB with batched progress reporting (Task #6)
      this.onLog?.("[DB] Initiating chunk garbage collection...");
      await clearTransfer(
        this.transferId,
        (cleared, total) => {
          this.cleanupCallback?.(cleared, total);
        },
        this.onLog
      );
      logger.debug("[RECEIVER] Cleared chunks from IndexedDB");
      let fileHash: string | undefined;
      if (finalBlob) {
        try {
          const ab = await finalBlob.arrayBuffer();
          const digest = await crypto.subtle.digest("SHA-256", ab);
          fileHash = arrayBufferToBase64(new Uint8Array(digest));
          logger.debug(
            { fileHash: fileHash?.slice(0, 8) },
            "[RECEIVER] Legacy final blob hash computed"
          );
        } catch (err) {
          logger.error({ err }, "[RECEIVER] Failed to compute legacy final blob hash");
        }
      }

      // Emit deterministic TRANSFER_COMPLETE event for legacy assemble path
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      import("../events/event-bus").then(({ default: eventBus }) => {
        eventBus.dispatchEvent({
          type: "TRANSFER_COMPLETE",
          transferId: this.transferId,
          fileHash,
        });
      });
    } catch (error) {
      logger.error({ error }, "Error assembling file");
    } finally {
      this.isAssembling = false;
    }
  }

  /**
   * Register progress callback
   */
  onProgress(callback: (progress: TransferProgress) => void): void {
    this.progressCallback = callback;
  }

  /**
   * Register completion callback
   */
  onComplete(callback: (blob: Blob | undefined, filename: string) => void): void {
    this.completeCallback = callback;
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
   * Register cleanup progress callback (Task #6)
   */
  onCleanup(callback: (cleared: number, total: number) => void): void {
    this.cleanupCallback = callback;
  }

  /**
   * Handle control messages from sender (cancel, pause, resume)
   */
  handleControlMessage(message: PeerMessage): boolean {
    if (message.transferId !== this.transferId) return false;
    if (this.status === "cancelled" || this.status === "complete") return false;

    if (message.type === "transfer-cancel") {
      logger.debug("[RECEIVER] Sender cancelled transfer");
      this.onLog?.("[SYS] Sender cancelled transfer. Initiating cleanup...");
      this.status = "cancelled";
      this.cancelCallback?.();
      // Clean up partial chunks from IndexedDB with batched progress reporting (Task #6)
      clearTransfer(
        this.transferId,
        (cleared, total) => {
          this.cleanupCallback?.(cleared, total);
        },
        this.onLog
      ).catch((err) => logger.error({ err }, "[RECEIVER] clearTransfer failed"));
      return true;
    }

    if (message.type === "transfer-pause") {
      logger.debug("[RECEIVER] Sender paused transfer");
      this.onLog?.("[SYS] Sender paused transfer.");
      this.status = "paused";
      this.pauseCallback?.(true);
      return true;
    }

    if (message.type === "transfer-resume") {
      logger.debug("[RECEIVER] Sender resumed transfer");
      this.onLog?.("[SYS] Sender resumed transfer.");
      this.status = "transferring";
      this.pauseCallback?.(false);
      return true;
    }

    if (message.type === "transfer-commit") {
      logger.debug("[RECEIVER] Sender requested commit (transfer-commit)");
      this.onLog?.("[SYS] Sender requested commit. Finalizing and committing file...");
      this.commitFinalize().catch((err) =>
        logger.error({ err }, "[RECEIVER] commitFinalize failed")
      );
      return true;
    }

    if (message.type === "transfer-complete") {
      // Backwards compatibility: treat as commit request
      logger.debug("[RECEIVER] Received legacy transfer-complete from sender, committing...");
      this.commitFinalize().catch((err) =>
        logger.error({ err }, "[RECEIVER] commitFinalize failed (legacy)")
      );
      return true;
    }

    return false;
  }

  /**
   * Defensive message sending wrapper
   */
  private async safeSend(message: unknown): Promise<void> {
    if (this.status === "cancelled") return;

    if (!this.connection) {
      logger.warn("[RECEIVER] No connection to send message");
      return;
    }

    if (!this.connection.open) {
      logger.warn("[RECEIVER] Connection not open. Waiting...");
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Timeout")), 5000);
        this.connection!.once("open", () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }

    try {
      this.connection.send(message);
      // Small buffer drain wait helper
      const peerConn = this.connection as unknown as {
        dataChannel?: RTCDataChannel;
        _dc?: RTCDataChannel;
      };
      const dc = peerConn.dataChannel || peerConn._dc;
      if (dc && dc.bufferedAmount > 0) {
        await new Promise<void>((resolve) => {
          const check = () => {
            if (dc.bufferedAmount === 0) resolve();
            else setTimeout(check, 50);
          };
          check();
          setTimeout(resolve, 500); // 500ms max wait
        });
      }
    } catch (err) {
      logger.error({ err }, "[RECEIVER] safeSend failed");
    }
  }

  /**
   * Cancel transfer from receiver side - notify sender and clean up
   */
  async cancel(): Promise<void> {
    if (this.status === "cancelled" || this.status === "complete") return;
    // IMPORTANT: Send the cancel message BEFORE setting status to cancelled,
    // because safeSend() short-circuits if status is already "cancelled".
    const cancelMessage: PeerMessage = {
      type: "transfer-cancel",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    await this.safeSend(cancelMessage);
    this.status = "cancelled";

    if (this.writableStream) {
      try {
        // abort() stops the stream.
        await this.writableStream.abort();
        this.writableStream = undefined;

        // Explicitly remove the file handle to ensure no partial/broken file is left on disk.
        // Some browsers don't automatically delete the file on abort().
        if (this.fileHandle && (this.fileHandle as any).remove) {
          try {
            await (this.fileHandle as any).remove();
            logger.debug("[RECEIVER] Partial file removed from disk");
            this.onLog?.("[FS] Partial file removed from disk.");
          } catch (removeErr) {
            logger.warn(
              { removeErr },
              "[RECEIVER] Failed to remove partial file via fileHandle.remove()"
            );
          }
        }
        this.fileHandle = undefined;
      } catch (err) {
        logger.error({ err }, "[RECEIVER] Failed to abort stream on cancel");
      }
    }

    // Clean up partial chunks from IndexedDB with batched progress reporting (Task #6)
    clearTransfer(
      this.storageId || this.transferId,
      (cleared, total) => {
        this.cleanupCallback?.(cleared, total);
      },
      this.onLog
    ).catch((err) => logger.error({ err }, "[RECEIVER] clearTransfer failed on cancel"));
    this.cancelCallback?.();
    logger.debug("[RECEIVER] Transfer cancelled");
  }

  /**
   * Pause transfer - notify sender to stop sending chunks
   */
  async pause(): Promise<void> {
    if (this.status === "paused" || this.status === "cancelled") return;
    this.status = "paused";
    const pauseMessage: PeerMessage = {
      type: "transfer-pause",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    await this.safeSend(pauseMessage);
    logger.debug("[RECEIVER] Transfer paused by receiver");
  }

  /**
   * Resume transfer - notify sender to continue sending chunks
   */
  async resume(): Promise<void> {
    if (this.status !== "paused") return;
    this.status = "transferring";
    const resumeMessage: PeerMessage = {
      type: "transfer-resume",
      transferId: this.transferId,
      payload: null,
      timestamp: Date.now(),
    };
    await this.safeSend(resumeMessage);
    logger.debug("[RECEIVER] Transfer resumed by receiver");
  }

  getStatus(): TransferStatus {
    return this.status;
  }

  /**
   * Get transfer ID
   */
  getTransferId(): string {
    return this.transferId;
  }

  /**
   * Check if file is encrypted
   */
  getIsEncrypted(): boolean {
    return this.isEncrypted;
  }

  /**
   * Get total chunks
   */
  getTotalChunks(): number {
    return this.totalChunks;
  }

  /**
   * Get filename
   */
  getFilename(): string {
    return this.filename;
  }

  /**
   * Get file size
   */
  getFileSize(): number {
    return this.fileSize;
  }

  /**
   * Get the chunk index to resume from (0 = start from beginning)
   */
  getResumeFromChunk(): number {
    return this.resumeFromChunk;
  }

  /**
   * Send resume-from message to sender so it skips already-received chunks.
   * Should be called after file-accept if resumeFromChunk > 0.
   */
  sendResumeFrom(): void {
    if (this.resumeFromChunk <= 0 || !this.connection) return;

    const msg: PeerMessage = {
      type: "resume-from",
      transferId: this.transferId,
      payload: { startChunk: this.resumeFromChunk },
      timestamp: Date.now(),
    };
    this.connection.send(msg);
    logger.debug({ startChunk: this.resumeFromChunk }, "[RECEIVER] Sent resume-from to sender");
    this.onLog?.(`[NET] Sent resume-from to sender: Skipping ${this.resumeFromChunk} chunks.`);
  }
}
