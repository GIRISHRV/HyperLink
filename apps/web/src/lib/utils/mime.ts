import mime from "mime";

/**
 * Maps a filename extension to a MIME type string.
 * Falls back to "application/octet-stream" for unknown extensions.
 */
export function getMimeType(filename: string): string {
  return mime.getType(filename) || "application/octet-stream";
}
