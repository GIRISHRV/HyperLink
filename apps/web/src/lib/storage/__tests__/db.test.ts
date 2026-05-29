import { describe, it, expect, vi, beforeEach } from "vitest";

// Pre-create in-memory stores for Dexie operations
const mockChunksStore: any[] = [];
const mockFilesStore = new Map<string, any>();

// Mock Dexie before importing db.ts
vi.mock("dexie", () => {
  return {
    default: class MockDexie {
      name: string;
      constructor(name: string) {
        this.name = name;
      }
      version() {
        return {
          stores: () => {},
        };
      }
    },
    minKey: -Infinity,
    maxKey: Infinity,
  };
});

// Import db and storage methods from db.ts
import {
  db,
  addChunk,
  clearTransfer,
  getLastReceivedChunkIndex,
  assembleFileFromCursor,
  addFile,
  getFile,
  deleteFile,
} from "../db";

// Override db client collections with mock queries
db.chunks = {
  put: vi.fn(async (chunk: any) => {
    mockChunksStore.push(chunk);
  }),
  where: vi.fn((keyPath: string) => {
    return {
      equals: vi.fn((val: any) => {
        const matching = mockChunksStore.filter((c) => c[keyPath] === val);
        return {
          count: vi.fn(async () => matching.length),
          limit: vi.fn((limitVal: number) => {
            const limited = matching.slice(0, limitVal);
            return {
              primaryKeys: vi.fn(async () =>
                limited.map((c) => c.id || mockChunksStore.indexOf(c))
              ),
            };
          }),
        };
      }),
      between: vi.fn((low: any, _high: any) => {
        const transferId = low[0];
        const matching = mockChunksStore
          .filter((c) => c.transferId === transferId)
          .sort((a, b) => a.chunkIndex - b.chunkIndex);

        return {
          last: vi.fn(async () => (matching.length > 0 ? matching[matching.length - 1] : null)),
          toArray: vi.fn(async () => matching),
        };
      }),
    };
  }),
  bulkDelete: vi.fn(async (keys: any[]) => {
    // Delete in reverse to prevent indexing issues during splicing
    const keysSorted = [...keys].sort((a, b) => b - a);
    for (const key of keysSorted) {
      mockChunksStore.splice(key, 1);
    }
  }),
} as any;

db.files = {
  put: vi.fn(async (file: any) => {
    mockFilesStore.set(file.transferId, file);
  }),
  get: vi.fn(async (key: string) => {
    return mockFilesStore.get(key) || null;
  }),
  delete: vi.fn(async (key: string) => {
    mockFilesStore.delete(key);
  }),
} as any;

describe("db storage manager", () => {
  beforeEach(() => {
    mockChunksStore.length = 0;
    mockFilesStore.clear();
    vi.clearAllMocks();
  });

  // ─── addChunk ──────────────────────────────────────────────────────────
  describe("addChunk", () => {
    it("stores a chunk with expected schema", async () => {
      const chunk = {
        transferId: "t1",
        chunkIndex: 0,
        data: new Blob([new Uint8Array([1, 2, 3])]),
        timestamp: Date.now(),
      };

      await addChunk(chunk);
      expect(db.chunks.put).toHaveBeenCalledWith({
        transferId: "t1",
        chunkIndex: 0,
        data: chunk.data,
      });
      expect(mockChunksStore[0]).toEqual({
        transferId: "t1",
        chunkIndex: 0,
        data: chunk.data,
      });
    });
  });

  // ─── clearTransfer ────────────────────────────────────────────────────
  describe("clearTransfer", () => {
    it("deletes all chunks for a given transferId progressive batching", async () => {
      vi.useFakeTimers();

      // Seed mock chunks
      mockChunksStore.push({ id: 0, transferId: "t3", chunkIndex: 0 });
      mockChunksStore.push({ id: 1, transferId: "t3", chunkIndex: 1 });
      mockChunksStore.push({ id: 2, transferId: "other", chunkIndex: 0 });

      const clearPromise = clearTransfer("t3");
      await vi.runAllTimersAsync();
      await clearPromise;

      expect(mockChunksStore.some((c) => c.transferId === "t3")).toBe(false);
      expect(mockChunksStore.some((c) => c.transferId === "other")).toBe(true);

      vi.useRealTimers();
    });

    it("reports progress via callbacks", async () => {
      vi.useFakeTimers();

      for (let i = 0; i < 5; i++) {
        mockChunksStore.push({ id: i, transferId: "t-prog", chunkIndex: i });
      }

      const onProgress = vi.fn();
      const onLog = vi.fn();
      const clearPromise = clearTransfer("t-prog", onProgress, onLog);

      await vi.runAllTimersAsync();
      await clearPromise;

      expect(onProgress).toHaveBeenCalledWith(5, 5);
      expect(onLog).toHaveBeenCalledWith(expect.stringContaining("Clearing temporary chunks"));

      vi.useRealTimers();
    });
  });

  // ─── getLastReceivedChunkIndex ────────────────────────────────────────
  describe("getLastReceivedChunkIndex", () => {
    it("returns -1 when no chunks exist", async () => {
      const result = await getLastReceivedChunkIndex("nonexistent");
      expect(result).toBe(-1);
    });

    it("returns the highest chunk index for a transfer", async () => {
      mockChunksStore.push({ transferId: "t4", chunkIndex: 0 });
      mockChunksStore.push({ transferId: "t4", chunkIndex: 1 });
      mockChunksStore.push({ transferId: "t4", chunkIndex: 5 });

      const result = await getLastReceivedChunkIndex("t4");
      expect(result).toBe(5);
    });
  });

  // ─── assembleFileFromCursor ──────────────────────────────────────────
  describe("assembleFileFromCursor", () => {
    it("progressively assembles chunks in sorted index order into a Blob", async () => {
      const part1 = new TextEncoder().encode("Hello ");
      const part2 = new TextEncoder().encode("World!");

      // Add out of order to ensure sorting works correctly
      mockChunksStore.push({ transferId: "t5", chunkIndex: 1, data: new Blob([part2]) });
      mockChunksStore.push({ transferId: "t5", chunkIndex: 0, data: new Blob([part1]) });

      const blob = await assembleFileFromCursor("t5", "text/plain");
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe("text/plain");

      const text = await blob.text();
      expect(text).toBe("Hello World!");
    });
  });

  // ─── addFile / getFile / deleteFile ───────────────────────────────────
  describe("file store operations", () => {
    it("saves, retrieves, and deletes a file", async () => {
      const blob = new Blob(["completed file content"], { type: "application/pdf" });
      await addFile("f1", "application/pdf", blob);

      expect(db.files.put).toHaveBeenCalledWith(
        expect.objectContaining({
          transferId: "f1",
          fileType: "application/pdf",
          data: blob,
        })
      );

      const retrieved = await getFile("f1");
      expect(retrieved).toBe(blob);

      await deleteFile("f1");
      expect(db.files.delete).toHaveBeenCalledWith("f1");

      const afterDelete = await getFile("f1");
      expect(afterDelete).toBeNull();
    });
  });
});
