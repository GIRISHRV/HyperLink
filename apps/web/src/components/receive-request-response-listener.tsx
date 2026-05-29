"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { getCurrentUser } from "@/lib/services/auth-service";
import { toast } from "sonner";

interface ReceiveRequestUpdatePayload {
  target_user_id?: string;
  status?: string;
}

export default function ReceiveRequestResponseListener() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let isCancelled = false;

    async function setupChannel() {
      const user = await getCurrentUser();
      if (!user?.id || isCancelled) {
        return null;
      }

      return supabase
        .channel(`receive-request-response-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "receive_requests",
            filter: `requester_user_id=eq.${user.id}`,
          },
          (payload) => {
            const updated = payload.new as ReceiveRequestUpdatePayload;
            const targetUserId = (updated.target_user_id || "").trim();
            const status = (updated.status || "").trim();

            if (!targetUserId || !status) {
              return;
            }

            // Saved peers page already owns request-response UX state handling.
            if (pathname === "/saved") {
              return;
            }

            if (status === "accepted") {
              toast.success("Peer accepted your request. Opening Send...");
              router.push(`/send?userId=${encodeURIComponent(targetUserId)}&source=request`);
              return;
            }

            if (status === "rejected") {
              toast.warning("Peer declined your request.");
              return;
            }

            if (status === "expired") {
              toast.warning("Receive request expired.");
            }
          }
        )
        .subscribe();
    }

    let channel: ReturnType<typeof supabase.channel> | null = null;

    void setupChannel().then((createdChannel) => {
      if (isCancelled) {
        if (createdChannel) {
          supabase.removeChannel(createdChannel);
        }
        return;
      }
      channel = createdChannel;
    });

    return () => {
      isCancelled = true;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [pathname, router]);

  return null;
}
