export function createPresenceSessionId(): string {
  if (typeof crypto !== "undefined") {
    if (typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === "function") {
      const arr = new Uint8Array(16);
      crypto.getRandomValues(arr);
      return Array.from(arr, (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
