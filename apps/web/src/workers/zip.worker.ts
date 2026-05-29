import * as Comlink from "comlink";
import { zipSync, Zippable } from "fflate";

export interface ZipFileInput {
  path: string;
  data: Uint8Array;
  mtime?: number;
}

const zipWorkerService = {
  zip(files: ZipFileInput[], onProgress: (progress: number) => void): Uint8Array {
    const zipData: Zippable = {};

    // Build zip data structure
    let fileIndex = 0;
    for (const file of files) {
      Object.assign(zipData, {
        [file.path]: [
          file.data,
          {
            level: 0, // No compression for speed
            mtime: file.mtime ? new Date(file.mtime) : new Date(),
          },
        ],
      });

      // Report progress (0-50% for preparation)
      fileIndex++;
      const progress = Math.floor((fileIndex / files.length) * 50);
      onProgress(progress);
    }

    // Perform ZIP compression
    onProgress(75);

    const zipped = zipSync(zipData, { level: 0 });

    onProgress(100);

    return zipped;
  },
};

Comlink.expose(zipWorkerService);

export type ZipWorkerType = typeof zipWorkerService;
