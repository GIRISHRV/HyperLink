import { z } from "zod";
import type { PeerMessage } from "@repo/types";

// SEC-014: Validate transferId is a proper UUID v4 format to prevent
// arbitrary data being embedded in the field as a covert side-channel.
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_MESSAGE_TYPES = [
  "file-offer",
  "file-accept",
  "file-reject",
  "chunk",
  "chunk-ack",
  "chunk-probe", // C3 fix
  "transfer-complete",
  "transfer-ready",
  "transfer-commit",
  "transfer-error",
  "transfer-cancel",
  "transfer-pause",
  "transfer-resume",
  "resume-from", // C3 fix
  "receiver-busy",
  "chat-message",
] as const;

const peerMessageSchema = z
  .object({
    type: z.enum(VALID_MESSAGE_TYPES),
    transferId: z.string().regex(UUID_V4_REGEX),
    timestamp: z.custom<number>((val) => typeof val === "number"),
  })
  .passthrough();

/**
 * Validate the shape of an incoming WebRTC peer message before processing.
 * Malicious peers could send crafted payloads; we reject anything
 * that doesn't match the expected schema instead of blindly casting.
 *
 * @returns A typed PeerMessage if valid, or null if the message is malformed.
 */
export function validatePeerMessage(data: unknown): PeerMessage | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;

  const result = peerMessageSchema.safeParse(data);
  if (!result.success) return null;

  return result.data as unknown as PeerMessage;
}
