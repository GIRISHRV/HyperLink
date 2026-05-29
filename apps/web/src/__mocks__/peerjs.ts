/**
 * Shared PeerJS mock for all test files.
 *
 * Usage in tests:
 *   vi.mock("peerjs", () => import("@/__mocks__/peerjs"));
 */
import { vi } from "vitest";

// ---------------------------------------------------------------------------
// MockDataConnection
// ---------------------------------------------------------------------------
export class MockDataConnection {
  open = true;
  peer = "remote-peer-id";
  metadata = {};
  serialization: string = "binary";
  reliable = true;
  label = "mock-label";
  type = "data";
  bufferSize = 0;
  dataChannel = {
    bufferedAmount: 0,
    readyState: "open" as string,
  };
  peerConnection: Record<string, any> = {
    signalingState: "stable" as string,
    iceConnectionState: "connected" as string,
    iceGatheringState: "complete" as string,
    localDescription: { type: "offer", sdp: "" },
    remoteDescription: { type: "answer", sdp: "" },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getStats: vi.fn().mockResolvedValue(new Map()),
  };

  private _events: Map<string, ((...args: unknown[]) => void)[]> = new Map();
  private _onceEvents: Map<string, ((...args: unknown[]) => void)[]> = new Map();

  on(event: string, callback: (...args: unknown[]) => void) {
    if (!this._events.has(event)) this._events.set(event, []);
    this._events.get(event)!.push(callback);
    return this;
  }

  once(event: string, callback: (...args: unknown[]) => void) {
    if (!this._onceEvents.has(event)) this._onceEvents.set(event, []);
    this._onceEvents.get(event)!.push(callback);
    return this;
  }

  off(event: string, callback?: (...args: unknown[]) => void) {
    if (callback) {
      this._events.set(
        event,
        (this._events.get(event) || []).filter((cb) => cb !== callback)
      );
      this._onceEvents.set(
        event,
        (this._onceEvents.get(event) || []).filter((cb) => cb !== callback)
      );
    } else {
      this._events.delete(event);
      this._onceEvents.delete(event);
    }
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    (this._events.get(event) || []).forEach((cb) => cb(...args));
    (this._onceEvents.get(event) || []).forEach((cb) => cb(...args));
    this._onceEvents.delete(event);
  }

  send: any = vi.fn();

  close() {
    this.open = false;
    this.emit("close");
  }
}

// ---------------------------------------------------------------------------
// MockPeer
// ---------------------------------------------------------------------------
export class MockPeer {
  id: string;
  options: unknown;
  open = false;
  connections = {};
  disconnected = false;
  destroyed = false;
  private _events: Map<string, ((...args: unknown[]) => void)[]> = new Map();

  constructor(id?: string | object, options?: object) {
    if (typeof id === "object") {
      options = id;
      id = undefined;
    }
    this.id = (id as string) || "mock-peer-id";
    this.options = options || {};

    // Auto-emit open after a microtask (controllable with fake timers)
    setTimeout(() => {
      if (!this.destroyed) {
        this.open = true;
        this.emit("open", this.id);
      }
    }, 10);
  }

  on(event: string, callback: (...args: unknown[]) => void) {
    if (!this._events.has(event)) this._events.set(event, []);
    this._events.get(event)!.push(callback);
    return this;
  }

  off(event: string, callback?: (...args: unknown[]) => void) {
    if (callback) {
      this._events.set(
        event,
        (this._events.get(event) || []).filter((cb) => cb !== callback)
      );
    } else {
      this._events.delete(event);
    }
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    (this._events.get(event) || []).forEach((cb) => cb(...args));
  }

  connect(_id: string, _options?: unknown) {
    return new MockDataConnection();
  }

  disconnect() {
    this.disconnected = true;
    this.emit("disconnected");
  }

  reconnect() {
    this.disconnected = false;
  }

  destroy() {
    this.destroyed = true;
    this.emit("close");
  }
}

// Default export matches `import Peer from "peerjs"`
const PeerConstructor = vi.fn(
  (id?: string | object, options?: object) => new MockPeer(id, options)
);
export default PeerConstructor;
export { MockDataConnection as DataConnection };
