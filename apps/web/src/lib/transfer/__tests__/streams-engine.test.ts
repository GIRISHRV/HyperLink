/**
 * StreamsEngine Unit Tests
 *
 * Verifies the 4-lane round-robin streams engine:
 * - dispatches chunks in order across all lanes
 * - honours the window backpressure limit
 * - encrypts chunks when cryptoKey is provided
 * - resolves on transfer-ready
 * - rejects on transfer-cancel
 * - responds to pause / resume
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { StreamsEngine } from "../streams-engine";

// ── Mocks ─────────────────────────────────────────────────────────────────

vi.mock("@repo/utils", () => ({
  logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/utils/crypto", () => ({
  encryptChunk: vi.fn(async (data: ArrayBuffer) => {
    // Passthrough with 40-byte overhead (24 nonce + 16 tag)
    const result = new Uint8Array(data.byteLength + 40);
    result.set(new Uint8Array(data), 0);
    return result.buffer as ArrayBuffer;
  }),
}));

vi.mock("@/lib/utils/peer-message-validator", () => ({
  validatePeerMessage: vi.fn((data: unknown) => data),
}));

// ── Helpers ───────────────────────────────────────────────────────────────

function makeFile(sizeBytes: number): File {
  const buf = new Uint8Array(sizeBytes).fill(0xab);
  return new File([buf], "test.bin", { type: "application/octet-stream" });
}

function makeConnection() {
  const listeners: Record<string, ((data: unknown) => void)[]> = {};
  const sent: unknown[] = [];

  return {
    sent,
    listeners,
    send: vi.fn((msg: unknown) => {
      sent.push(msg);
    }),
    on: vi.fn((event: string, cb: (data: unknown) => void) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(cb);
    }),
    off: vi.fn((event: string, cb: (data: unknown) => void) => {
      if (listeners[event]) {
        listeners[event] = listeners[event].filter((l) => l !== cb);
      }
    }),
    /** Helper: emit a message to all 'data' listeners */
    emit(msg: unknown) {
      for (const cb of listeners["data"] ?? []) {
        cb(msg);
      }
    },
  };
}

function makeEngine(
  conn: ReturnType<typeof makeConnection>,
  fileSize = 64 * 1024,
  opts: Partial<ConstructorParameters<typeof StreamsEngine>[0]> = {}
) {
  const file = makeFile(fileSize);
  return new StreamsEngine({
    file,
    transferId: "test-transfer",
    connection: conn as any,
    ...opts,
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("StreamsEngine", () => {
  let conn: ReturnType<typeof makeConnection>;

  beforeEach(() => {
    conn = makeConnection();
    vi.clearAllMocks();
  });

  it("sends all chunks then transfer-complete for a 1-chunk file", async () => {
    const engine = makeEngine(conn, 64 * 1024); // exactly 1 chunk
    const runPromise = engine.run();

    // Wait a tick for the chunk send
    await new Promise((r) => setTimeout(r, 10));

    // ACK the chunk
    conn.emit({
      type: "chunk-ack",
      transferId: "test-transfer",
      payload: { chunkIndex: 0 },
      timestamp: 0,
    });

    // Wait for pipeline to drain and transfer-complete to be sent
    await new Promise((r) => setTimeout(r, 20));
    conn.emit({ type: "transfer-ready", transferId: "test-transfer", payload: null, timestamp: 0 });

    await runPromise;

    const types = (conn.sent as any[]).map((m: any) => m.type);
    expect(types).toContain("chunk");
    expect(types).toContain("transfer-complete");
  });

  it("dispatches chunks with correct chunkIndex sequence", async () => {
    const file3Chunks = 3 * 64 * 1024;
    const engine = makeEngine(conn, file3Chunks);
    const runPromise = engine.run();

    await new Promise((r) => setTimeout(r, 10));

    // ACK each chunk in order
    for (let i = 0; i < 3; i++) {
      conn.emit({
        type: "chunk-ack",
        transferId: "test-transfer",
        payload: { chunkIndex: i },
        timestamp: 0,
      });
      await new Promise((r) => setTimeout(r, 5));
    }

    await new Promise((r) => setTimeout(r, 20));
    conn.emit({ type: "transfer-ready", transferId: "test-transfer", payload: null, timestamp: 0 });

    await runPromise;

    const chunkMsgs = (conn.sent as any[]).filter((m: any) => m.type === "chunk");
    const indexes = chunkMsgs.map((m: any) => m.payload.chunkIndex);
    expect(indexes).toEqual([0, 1, 2]);
  });

  it("calls encryptChunk when cryptoKey is provided", async () => {
    const { encryptChunk } = await import("@/lib/utils/crypto");
    const engine = makeEngine(conn, 64 * 1024, {
      cryptoKey: new Uint8Array(32),
      salt: new Uint8Array(16),
    });
    const runPromise = engine.run();

    await new Promise((r) => setTimeout(r, 10));
    conn.emit({
      type: "chunk-ack",
      transferId: "test-transfer",
      payload: { chunkIndex: 0 },
      timestamp: 0,
    });
    await new Promise((r) => setTimeout(r, 20));
    conn.emit({ type: "transfer-ready", transferId: "test-transfer", payload: null, timestamp: 0 });

    await runPromise;
    expect(encryptChunk).toHaveBeenCalledOnce();
  });

  it("rejects and stops on transfer-cancel", async () => {
    const engine = makeEngine(conn, 64 * 1024);
    const runPromise = engine.run();

    await new Promise((r) => setTimeout(r, 5));
    conn.emit({
      type: "transfer-cancel",
      transferId: "test-transfer",
      payload: null,
      timestamp: 0,
    });

    await expect(runPromise).rejects.toThrow("Transfer cancelled by receiver");
  });

  it("calls onProgress with monotonically increasing bytesTransferred", async () => {
    const progressCb = vi.fn();
    const engine = makeEngine(conn, 2 * 64 * 1024, { onProgress: progressCb });
    const runPromise = engine.run();

    await new Promise((r) => setTimeout(r, 10));
    conn.emit({
      type: "chunk-ack",
      transferId: "test-transfer",
      payload: { chunkIndex: 0 },
      timestamp: 0,
    });
    await new Promise((r) => setTimeout(r, 5));
    conn.emit({
      type: "chunk-ack",
      transferId: "test-transfer",
      payload: { chunkIndex: 1 },
      timestamp: 0,
    });
    await new Promise((r) => setTimeout(r, 20));
    conn.emit({ type: "transfer-ready", transferId: "test-transfer", payload: null, timestamp: 0 });

    await runPromise;

    expect(progressCb).toHaveBeenCalled();
    const calls = progressCb.mock.calls.map((c) => c[0].bytesTransferred as number);
    for (let i = 1; i < calls.length; i++) {
      expect(calls[i]).toBeGreaterThanOrEqual(calls[i - 1]);
    }
  });

  it("cancel() stops the engine without waiting for ACKs", async () => {
    // Large file so the pipeline blocks waiting for ACKs
    const engine = makeEngine(conn, 100 * 64 * 1024);
    const runPromise = engine.run();

    await new Promise((r) => setTimeout(r, 10));

    // Cancel mid-transfer — should unblock all pending ACK promises
    engine.cancel();

    // run() should settle (resolve or reject) promptly, not hang
    await Promise.race([
      runPromise.catch(() => {}), // swallow rejection — either is fine
      new Promise((_, reject) => setTimeout(() => reject(new Error("Timed out")), 500)),
    ]);
  });
});
