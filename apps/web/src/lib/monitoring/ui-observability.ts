import { logger } from "@repo/utils";

export type TransferFlow = "send" | "receive";
export type RetryPathway = "normal" | "compatibility" | "route_refresh";

const FLOW_ENTRY_KEY = {
  send: "hl_send_flow_entered_at",
  receive: "hl_receive_flow_entered_at",
} as const;

const FLOW_ATTEMPT_KEY = {
  send: "hl_send_flow_attempted",
  receive: "hl_receive_flow_attempted",
} as const;

function getEntryKey(flow: TransferFlow): string {
  return flow === "send" ? FLOW_ENTRY_KEY.send : FLOW_ENTRY_KEY.receive;
}

function getAttemptKey(flow: TransferFlow): string {
  return flow === "send" ? FLOW_ATTEMPT_KEY.send : FLOW_ATTEMPT_KEY.receive;
}

function nowIso() {
  return new Date().toISOString();
}

export function trackUiEvent(event: string, payload: Record<string, unknown> = {}) {
  logger.info(
    {
      event,
      timestamp: nowIso(),
      ...payload,
    },
    "ui_observability"
  );
}

export function markFlowEntered(flow: TransferFlow) {
  if (typeof window === "undefined") {
    return;
  }

  const entryKey = getEntryKey(flow);
  const current = window.sessionStorage.getItem(entryKey);
  if (!current) {
    window.sessionStorage.setItem(entryKey, String(Date.now()));
  }

  trackUiEvent("transfer_setup_entered", { flow });
}

export function markFlowAttempted(flow: TransferFlow) {
  if (typeof window !== "undefined") {
    const attemptKey = getAttemptKey(flow);
    window.sessionStorage.setItem(attemptKey, "true");
  }

  trackUiEvent("transfer_setup_attempted", { flow });
}

export function trackSetupDropoff(
  flow: TransferFlow,
  stage: string,
  details: Record<string, unknown>
) {
  if (typeof window === "undefined") {
    return;
  }

  const attemptKey2 = getAttemptKey(flow);
  const attempted = window.sessionStorage.getItem(attemptKey2) === "true";
  if (attempted) {
    return;
  }

  trackUiEvent("transfer_setup_dropoff", {
    flow,
    stage,
    ...details,
  });
}

export function trackCancelReason(flow: TransferFlow, reason: string, status: string) {
  trackUiEvent("transfer_cancel_reason", {
    flow,
    reason,
    status,
  });
}

export function trackRetryPathway(flow: TransferFlow, pathway: RetryPathway, status: string) {
  trackUiEvent("transfer_retry_pathway", {
    flow,
    pathway,
    status,
  });
}

export function trackFirstSuccessIfNeeded(
  flow: TransferFlow,
  userId: string | undefined,
  details: Record<string, unknown> = {}
) {
  if (typeof window === "undefined" || !userId) {
    return;
  }

  const firstSuccessKey = `hl_first_success_${userId}_${flow}`;
  const alreadyRecorded = window.localStorage.getItem(firstSuccessKey) === "true";
  if (alreadyRecorded) {
    return;
  }

  const startTimestamp = Number(window.sessionStorage.getItem(getEntryKey(flow)) || "0");
  const elapsedMs = startTimestamp > 0 ? Date.now() - startTimestamp : null;

  window.localStorage.setItem(firstSuccessKey, "true");

  trackUiEvent("transfer_first_success", {
    flow,
    userId,
    elapsedMs,
    ...details,
  });
}

export function resetFlowTracking(flow: TransferFlow) {
  if (typeof window === "undefined") {
    return;
  }

  window.sessionStorage.removeItem(getEntryKey(flow));
  window.sessionStorage.removeItem(getAttemptKey(flow));
}
