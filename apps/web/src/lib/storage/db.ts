import Dexie, { type Table } from "dexie";
import type { FileChunk } from "@repo/types";
import { logger } from "@repo/utils";

export interface StoredChunk {
  id?: number;
  transferId: string;
  chunkIndex: number;
  data: Blob;
}

export interface StoredFile {
  transferId: string;
  fileType: string;
  data: Blob;
  timestamp: number;
}

class HyperLinkDB extends Dexie {
  chunks!: Table<StoredChunk>;
  files!: Table<StoredFile>;

  constructor() {
    super("hyperlink-v2");
    this.version(1).stores({
      chunks: "++id, transferId, [transferId+chunkIndex]",
      files: "transferId",
    });
  }
}

export const db = new HyperLinkDB();

/**
 * Add a chunk to IndexedDB using Dexie
 */
export async function addChunk(chunk: FileChunk): Promise<void> {
  await db.chunks.put({
    transferId: chunk.transferId,
    chunkIndex: chunk.chunkIndex,
    data: chunk.data,
  });
}

/**
 * Clear all chunks for a transfer progressively to avoid UI blockup
 */
export async function clearTransfer(
  transferId: string,
  onProgress?: (cleared: number, total: number) => void,
  onLog?: (msg: string) => void
): Promise<void> {
  const total = await db.chunks.where("transferId").equals(transferId).count();
  if (total === 0) return;

  let cleared = 0;
  const BATCH_SIZE = 1000;

  while (cleared < total) {
    const chunkIds = await db.chunks
      .where("transferId")
      .equals(transferId)
      .limit(BATCH_SIZE)
      .primaryKeys();

    if (chunkIds.length === 0) break;

    await db.chunks.bulkDelete(chunkIds);
    cleared += chunkIds.length;

    onProgress?.(cleared, total);
    onLog?.(`[DB] Clearing temporary chunks from database (${cleared}/${total})...`);

    // Yield to main thread to permit UI interactions
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  logger.debug({ transferId, totalChunks: total }, "[DB] Successfully cleared transfer chunks");
  onLog?.("[DB] Successfully cleared transfer chunks.");
}

/**
 * Get the highest chunk index received for a transfer (for resumption).
 * Returns -1 if no chunks exist.
 */
export async function getLastReceivedChunkIndex(transferId: string): Promise<number> {
  const lastChunk = await db.chunks
    .where("[transferId+chunkIndex]")
    .between([transferId, Dexie.minKey], [transferId, Dexie.maxKey])
    .last();

  return lastChunk ? lastChunk.chunkIndex : -1;
}

/**
 * Assemble a file progressively from the Dexie DB to avoid V8 heap OOM crashes.
 */
export async function assembleFileFromCursor(transferId: string, fileType: string): Promise<Blob> {
  // Leverage Dexie composite index sorting to fetch sorted chunks sequentially
  const chunks = await db.chunks
    .where("[transferId+chunkIndex]")
    .between([transferId, Dexie.minKey], [transferId, Dexie.maxKey])
    .toArray();

  const finalParts = chunks.map((c) => c.data);
  return new Blob(finalParts, { type: fileType });
}

/**
 * Save a completed file to Dexie DB
 */
export async function addFile(transferId: string, fileType: string, data: Blob): Promise<void> {
  try {
    await db.files.put({
      transferId,
      fileType,
      data,
      timestamp: Date.now(),
    });
  } catch (err) {
    logger.error({ err, transferId }, "Failed to save file to Dexie");
    throw err;
  }
}

/**
 * Retrieve a file blob from Dexie DB
 */
export async function getFile(transferId: string): Promise<Blob | null> {
  try {
    const record = await db.files.get(transferId);
    return record ? record.data : null;
  } catch (err) {
    logger.error({ err, transferId }, "Failed to retrieve file from Dexie");
    throw err;
  }
}

/**
 * Delete a completed file from storage
 */
export async function deleteFile(transferId: string): Promise<void> {
  await db.files.delete(transferId);
}
