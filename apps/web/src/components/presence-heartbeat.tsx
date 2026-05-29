"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getCurrentUser } from "@/lib/services/auth-service";
import { updateUserPresence } from "@/lib/services/profile-service";
import { logger } from "@repo/utils";

const HEARTBEAT_INTERVAL_MS = 15_000;

function shouldPublishIdlePresence(pathname: string) {
  if (!pathname) {
    return false;
  }

  if (pathname === "/send" || pathname.startsWith("/send/")) {
    return false;
  }

  if (pathname === "/receive" || pathname.startsWith("/receive/")) {
    return false;
  }

  return true;
}

export default function PresenceHeartbeat() {
  const pathname = usePathname();

  useEffect(() => {
    if (!shouldPublishIdlePresence(pathname)) {
      return;
    }

    let isCancelled = false;

    const publishHeartbeat = async () => {
      const user = await getCurrentUser();
      if (!user?.id || isCancelled) {
        return;
      }

      try {
        await updateUserPresence(user.id, {
          presence_mode: "idle",
        });
      } catch (error) {
        logger.debug({ error }, "[PRESENCE] Idle heartbeat failed");
      }
    };

    void publishHeartbeat();

    const intervalId = window.setInterval(() => {
      void publishHeartbeat();
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
    };
  }, [pathname]);

  return null;
}
