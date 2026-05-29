/**
 * StreamsEngine — Phase 5: Native Web Streams Transfer
 *
 * Replaces the manual pump/ack loop with a ReadableStream pipeline.
 * Round-robins chunks across 4 virtual sequence lanes (one DataChannel,
 * 4 in-flight windows) for maximised SCTP stream utilisation.
 *
 * Enabled when NEXT_PUBLIC_STREAMS_ENGINE=true.
 */

import type { DataConnection } from "peerjs";
import type { PeerMessage, ChunkPayload, TransferProgress } from "@repo/types";

import { encryptChunk } from "@/lib/utils/crypto";
import { validatePeerMessage } from "@/lib/utils/peer-message-validator";

const CHUNK_SIZE = 64 * 1024; // 64KB — fixed for simplicity, no adaptive scaling
const NUM_LANES = 4;
const WINDOW_PER_LANE = 4; // Max un-acked chunks per lane
const MAX_TOTAL_INFLIGHT = NUM_LANES * WINDOW_PER_LANE; // 16 chunks max in-flight

export interface StreamsEngineOptions {
  file: File;
  transferId: string;
  connection: DataConnection;
  cryptoKey?: Uint8Array;
  salt?: Uint8Array;
  onProgress?: (progress: TransferProgress) => void;
  onLog?: (msg: string) => void;
}

export class StreamsEngine {
  private file: File;
  private transferId: string;
  private connection: DataConnection;
  private cryptoKey?: Uint8Array;
  private salt?: Uint8Array;
  private onProgress?: (progress: TransferProgress) => void;
  private onLog?: (msg: string) => void;

  private cancelled = false;
  private paused = false;
  private bytesSent = 0;
  private startTime = 0;

  // ACK tracking — keyed by chunkIndex
  private pendingAcks = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();
  private inflightCount = 0;
  private resumeInflight?: () => void;

  constructor(opts: StreamsEngineOptions) {
    this.file = opts.file;
    this.transferId = opts.transferId;
    this.connection = opts.connection;
    this.cryptoKey = opts.cryptoKey;
    this.salt = opts.salt;
    this.onProgress = opts.onProgress;
    this.onLog = opts.onLog;
  }

  /**
   * Run the streams transfer pipeline.
   * Resolves when the receiver sends `transfer-ready`.
   */
  async run(): Promise<void> {
    this.startTime = Date.now();
    this.onLog?.("[STREAMS] 🚀 Streams engine started");

    return new Promise<void>((resolve, reject) => {
      // Listen for ACKs and control messages
      const onData = (raw: unknown) => {
        const msg = validatePeerMessage(raw);
        if (!msg || msg.transferId !== this.transferId) return;

        if (msg.type === "chunk-ack") {
          const { chunkIndex } = msg.payload as { chunkIndex: number };
          const entry = this.pendingAcks.get(chunkIndex);
          if (entry) {
            this.pendingAcks.delete(chunkIndex);
            this.inflightCount--;
            entry.resolve();
            this.resumeInflight?.();
          }
        } else if (msg.type === "transfer-ready") {
          this.onLog?.(
            "[STREAMS] ✅ Receiver confirmed all chunks persisted. Sending transfer-complete..."
          );
          const completeMsg: PeerMessage = {
            type: "transfer-complete",
            transferId: this.transferId,
            payload: null,
            timestamp: Date.now(),
          };
          this.connection.send(completeMsg);
          cleanup();
          resolve();
        } else if (msg.type === "transfer-cancel") {
          this.cancelled = true;
          cleanup();
          reject(new Error("Transfer cancelled by receiver"));
        } else if (msg.type === "transfer-pause") {
          this.paused = true;
        } else if (msg.type === "transfer-resume") {
          this.paused = false;
          this.resumeInflight?.();
        }
      };

      const cleanup = () => {
        this.connection.off("data", onData);
      };

      this.connection.on("data", onData);

      // Kick off the pipeline
      this.streamChunks()
        .then(() => {
          this.onLog?.(
            "[STREAMS] All chunks dispatched. Waiting for receiver transfer-ready confirmation..."
          );
        })
        .catch((err) => {
          cleanup();
          reject(err);
        });
    });
  }

  /**
   * Stream the file through 4 round-robin lanes.
   */
  private async streamChunks(): Promise<void> {
    const totalBytes = this.file.size;
    let chunkIndex = 0;
    let offset = 0;

    const activeSends: Promise<void>[] = [];

    while (offset < totalBytes && !this.cancelled) {
      // Pause-awareness
      while (this.paused && !this.cancelled) {
        await sleep(50);
      }

      // Window backpressure — wait until there's room for a new chunk
      if (this.inflightCount >= MAX_TOTAL_INFLIGHT) {
        await new Promise<void>((resume) => {
          this.resumeInflight = resume;
        });
        this.resumeInflight = undefined;
        continue;
      }

      const end = Math.min(offset + CHUNK_SIZE, totalBytes);
      const lane = chunkIndex % NUM_LANES;

      const sendPromise = this.prepareAndSendChunk(chunkIndex, offset, end, lane);
      activeSends.push(sendPromise);

      // Clean up resolved promises from activeSends array to keep memory small
      sendPromise
        .then(() => {
          const idx = activeSends.indexOf(sendPromise);
          if (idx > -1) activeSends.splice(idx, 1);
        })
        .catch(() => {});

      offset = end;
      chunkIndex++;
    }

    // Wait for all in-flight sends to finish
    await Promise.all(activeSends);
  }

  /**
   * Read, optionally encrypt, and dispatch a single chunk.
   */
  private async prepareAndSendChunk(
    chunkIndex: number,
    start: number,
    end: number,
    lane: number
  ): Promise<void> {
    const rawSize = end - start;
    let data: ArrayBuffer = await this.file.slice(start, end).arrayBuffer();
    if (this.cancelled) return;

    if (this.cryptoKey) {
      data = await encryptChunk(data, this.cryptoKey, this.salt);
    }

    const msg: PeerMessage<ChunkPayload> = {
      type: "chunk",
      transferId: this.transferId,
      payload: {
        chunkIndex,
        data,
        offset: start,
        chunkSize: CHUNK_SIZE,
        windowSize: WINDOW_PER_LANE,
        ...(lane > 0 ? { lane } : {}),
      } as ChunkPayload & { lane?: number },
      timestamp: Date.now(),
    };

    this.inflightCount++;
    this.connection.send(msg);
    this.bytesSent += rawSize;

    // Report progress
    if (this.onProgress) {
      const elapsed = Math.max(1, Date.now() - this.startTime);
      const speed = this.bytesSent / (elapsed / 1000);
      const timeRemaining = speed > 0 ? (this.file.size - this.bytesSent) / speed : 0;
      this.onProgress({
        transferId: this.transferId,
        bytesTransferred: this.bytesSent,
        totalBytes: this.file.size,
        percentage: Math.min((this.bytesSent / this.file.size) * 100, 100),
        speed,
        timeRemaining,
        chunkSize: CHUNK_SIZE,
        windowSize: WINDOW_PER_LANE,
      });
    }

    // Wait for the ACK — rejects immediately if cancel() was called
    await new Promise<void>((resolve, reject) => {
      this.pendingAcks.set(chunkIndex, { resolve, reject });
    });
  }

  cancel(): void {
    this.cancelled = true;
    // Reject all pending ACK promises to unblock the pipeline immediately
    for (const [, entry] of this.pendingAcks) {
      entry.reject(new Error("Transfer cancelled"));
    }
    this.pendingAcks.clear();
    this.resumeInflight?.();
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.resumeInflight?.();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
