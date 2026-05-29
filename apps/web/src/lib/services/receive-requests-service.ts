import { supabase } from "@/lib/supabase/client";
import { withRetry } from "@/lib/utils/with-retry";
import { logger } from "@repo/utils";

export interface PendingReceiveRequest {
  id: string;
  requester_user_id: string;
  requester_display_name: string;
  message: string | null;
  requested_at: string;
  expires_at: string;
}

export interface ReceiveRequestCreateResult {
  request_id: string;
  target_user_id: string;
  requested_at: string;
  expires_at: string;
}

function isUuidLike(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function createReceiveRequest(
  targetUserId: string,
  message?: string
): Promise<ReceiveRequestCreateResult | null> {
  const normalizedTargetUserId = targetUserId.trim();
  if (!normalizedTargetUserId || !isUuidLike(normalizedTargetUserId)) {
    logger.warn({ targetUserId }, "[REQUEST] create skipped: invalid target user id");
    return null;
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("create_receive_request", {
      p_target_user_id: normalizedTargetUserId,
      p_message: message?.trim() || null,
    })
  );

  if (error) {
    logger.warn(
      {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
        targetUserId: normalizedTargetUserId,
      },
      "[REQUEST] create failed"
    );
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") {
    return null;
  }

  return {
    request_id: String((row as ReceiveRequestCreateResult).request_id),
    target_user_id: String((row as ReceiveRequestCreateResult).target_user_id),
    requested_at: String((row as ReceiveRequestCreateResult).requested_at),
    expires_at: String((row as ReceiveRequestCreateResult).expires_at),
  };
}

export async function getPendingReceiveRequests(): Promise<PendingReceiveRequest[]> {
  const { data, error } = await withRetry(() => supabase.rpc("get_pending_receive_requests"));

  if (error) {
    logger.warn({ error }, "[REQUEST] failed to fetch pending receive requests");
    return [];
  }

  if (!Array.isArray(data)) {
    return [];
  }

  return data.filter((item): item is PendingReceiveRequest => {
    return (
      typeof item === "object" &&
      item !== null &&
      typeof (item as PendingReceiveRequest).id === "string" &&
      typeof (item as PendingReceiveRequest).requester_user_id === "string" &&
      typeof (item as PendingReceiveRequest).requester_display_name === "string" &&
      (((item as PendingReceiveRequest).message ?? null) === null ||
        typeof (item as PendingReceiveRequest).message === "string") &&
      typeof (item as PendingReceiveRequest).requested_at === "string" &&
      typeof (item as PendingReceiveRequest).expires_at === "string"
    );
  });
}

export async function respondReceiveRequest(requestId: string, accept: boolean): Promise<boolean> {
  const normalizedRequestId = requestId.trim();
  if (!normalizedRequestId) {
    return false;
  }

  const { data, error } = await withRetry(() =>
    supabase.rpc("respond_receive_request", {
      p_request_id: normalizedRequestId,
      p_accept: accept,
    })
  );

  if (error) {
    logger.warn({ error, requestId: normalizedRequestId, accept }, "[REQUEST] respond failed");
    return false;
  }

  return Boolean(data);
}

export async function cleanupExpiredReceiveRequests(): Promise<number> {
  const { data, error } = await withRetry(() => supabase.rpc("cleanup_expired_receive_requests"));

  if (error) {
    logger.debug({ error }, "[REQUEST] cleanup expired failed");
    return 0;
  }

  return typeof data === "number" ? data : 0;
}
