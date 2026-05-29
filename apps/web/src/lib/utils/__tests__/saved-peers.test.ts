import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSavedPeers,
  getSavedPeers,
  removeSavedPeerByUser,
  savePeerByUser,
} from "@/lib/utils/saved-peers";

describe("saved-peers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns empty array when storage is empty", () => {
    expect(getSavedPeers()).toEqual([]);
  });

  it("saves and loads peer by user", () => {
    const saved = savePeerByUser("user-a", {
      lastKnownPeerId: "peer-a",
      lastKnownMode: "receive",
    });

    expect(saved).toBe(true);

    const peers = getSavedPeers();
    expect(peers).toHaveLength(1);
    expect(peers[0].userId).toBe("user-a");
    expect(peers[0].lastKnownPeerId).toBe("peer-a");
    expect(peers[0].lastKnownMode).toBe("receive");
  });

  it("deduplicates same user and keeps newest save first", () => {
    savePeerByUser("user-a", { lastKnownPeerId: "peer-old" });
    savePeerByUser("user-b", { lastKnownPeerId: "peer-b" });
    savePeerByUser("user-a", { lastKnownPeerId: "peer-new" });

    const peers = getSavedPeers();
    expect(peers).toHaveLength(2);
    expect(peers[0].userId).toBe("user-a");
    expect(peers[0].lastKnownPeerId).toBe("peer-new");
    expect(peers[1].userId).toBe("user-b");
  });

  it("removes saved peer by user", () => {
    savePeerByUser("user-a", { lastKnownPeerId: "peer-a" });
    savePeerByUser("user-b", { lastKnownPeerId: "peer-b" });

    const removed = removeSavedPeerByUser("user-a");
    expect(removed).toBe(true);

    const peers = getSavedPeers();
    expect(peers).toHaveLength(1);
    expect(peers[0].userId).toBe("user-b");
  });

  it("clears all saved peers", () => {
    savePeerByUser("user-a");
    savePeerByUser("user-b");

    const cleared = clearSavedPeers();
    expect(cleared).toBe(true);
    expect(getSavedPeers()).toEqual([]);
  });
});
