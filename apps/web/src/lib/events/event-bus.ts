"use client";

import { store } from "./store";

export type EventPayload = { type: string; timestamp?: number; [k: string]: any };

export function dispatchEvent(ev: EventPayload) {
  if (typeof window !== "undefined") {
    if (!(window as any).__TRANSFER_LOGS__) {
      (window as any).__TRANSFER_LOGS__ = [];
    }
    (window as any).__TRANSFER_LOGS__.push({ ...ev, timestamp: ev.timestamp || Date.now() });

    if (!(window as any).__TEST_API__) {
      (window as any).__TEST_API__ = {
        getLogs: () => (window as any).__TRANSFER_LOGS__ || [],
      };
    }
  }

  if (ev && typeof ev.type === "string") {
    if (ev.type === "TRANSFER_PROGRESS") {
      store.dispatch({
        type: "TRANSFER_PROGRESS",
        bytesTransferred: ev.bytesTransferred,
        speed: ev.speed,
        remaining: ev.remaining ?? ev.timeRemaining,
        chunkSize: ev.chunkSize,
        windowSize: ev.windowSize,
      });
    } else if (ev.type === "TRANSFER_COMPLETE") {
      if (ev.success === false) {
        store.dispatch({
          type: "TRANSFER_FAILED",
          error: ev.error || "Transfer failed",
        });
      } else {
        store.dispatch({
          type: "TRANSFER_COMPLETE",
        });
      }
    } else {
      store.dispatch(ev as any);
    }
  }
}

export function subscribe(_fn: (ev: EventPayload) => void) {
  // Stub - no longer required as XState manages subscriptions reactively
  return () => {};
}

export function getLogs(): EventPayload[] {
  // Return list of string logs mapped to EventPayload format if requested
  const state = store.getState();
  return state.logs.map((msg) => ({ type: "LOG_ADDED", message: msg }));
}

export function clearLogs(): void {
  // Reset session logs via RESET
  store.dispatch({ type: "RESET" });
}

export default { dispatchEvent, subscribe, getLogs, clearLogs };
