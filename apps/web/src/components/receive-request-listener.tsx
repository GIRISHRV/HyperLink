"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import {
  getPendingReceiveRequests,
  respondReceiveRequest,
  type PendingReceiveRequest,
} from "@/lib/services/receive-requests-service";
import { getCurrentUser } from "@/lib/services/auth-service";
import { supabase } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { toast } from "sonner";

function formatRequestedAt(value: string) {
  return new Date(value).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function ReceiveRequestListener() {
  const pathname = usePathname();
  const router = useRouter();

  const [, setRequests] = useState<PendingReceiveRequest[]>([]);
  const [activeRequest, setActiveRequest] = useState<PendingReceiveRequest | null>(null);
  const [isResponding, setIsResponding] = useState(false);

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function loadPending() {
      const user = await getCurrentUser();
      if (!user?.id || isCancelled || !isMountedRef.current) {
        return;
      }

      const pending = await getPendingReceiveRequests();
      if (isCancelled || !isMountedRef.current) {
        return;
      }

      setRequests(pending);
      setActiveRequest((current) => {
        if (current) {
          const stillThere = pending.find((item) => item.id === current.id);
          return stillThere || pending[0] || null;
        }
        return pending[0] || null;
      });
    }

    void loadPending();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    let channelActive = true;

    async function setupChannel() {
      const user = await getCurrentUser();
      if (!user?.id || !channelActive || !isMountedRef.current) {
        return;
      }

      const channel = supabase
        .channel(`incoming-receive-requests-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "receive_requests",
            filter: `target_user_id=eq.${user.id}`,
          },
          async () => {
            const pending = await getPendingReceiveRequests();
            if (!channelActive || !isMountedRef.current) {
              return;
            }
            setRequests(pending);
            setActiveRequest((current) => current || pending[0] || null);
            if (pending.length > 0) {
              toast.info("New receive request arrived.");
            }
          }
        )
        .subscribe();

      return channel;
    }

    let createdChannel: RealtimeChannel | null = null;

    void setupChannel().then((channel) => {
      if (!channelActive) {
        if (channel) {
          supabase.removeChannel(channel);
        }
        return;
      }
      createdChannel = channel || null;
    });

    return () => {
      channelActive = false;
      if (createdChannel) {
        supabase.removeChannel(createdChannel);
      }
    };
  }, []);

  const handleCloseModal = () => {
    setActiveRequest(null);
  };

  const popNextRequest = () => {
    if (!activeRequest) {
      return;
    }

    setRequests((prev) => {
      const next = prev.filter((item) => item.id !== activeRequest.id);
      setActiveRequest(next[0] || null);
      return next;
    });
  };

  const handleRespond = async (accept: boolean) => {
    if (!activeRequest) {
      return;
    }

    setIsResponding(true);
    const ok = await respondReceiveRequest(activeRequest.id, accept);
    setIsResponding(false);

    if (!ok) {
      toast.error("Could not update request status.");
      return;
    }

    const requesterLabel = activeRequest.requester_display_name || "sender";

    if (accept) {
      toast.success(`Accepted request from ${requesterLabel}. Opening Receive...`);
      if (pathname !== "/receive") {
        router.push("/receive?requested=1");
      }
    } else {
      toast.info(`Declined request from ${requesterLabel}.`);
    }

    popNextRequest();
  };

  if (!activeRequest) {
    return null;
  }

  return (
    <Modal isOpen={true} onClose={handleCloseModal} ariaLabel="Incoming receive request">
      <div className="space-y-4">
        <div>
          <h3 className="text-xl font-black uppercase tracking-wider text-white mb-1">
            Incoming Receive Request
          </h3>
          <p className="text-sm text-gray-300">
            {activeRequest.requester_display_name || "A saved peer"} asked you to open Receive mode.
          </p>
          <p className="text-xs text-gray-500 mt-2 font-mono uppercase tracking-wider">
            Requested at {formatRequestedAt(activeRequest.requested_at)}
          </p>
          {activeRequest.message && (
            <p className="text-xs text-gray-400 mt-2 border border-white/10 bg-white/5 px-3 py-2">
              {activeRequest.message}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isResponding}
            onClick={() => void handleRespond(false)}
            className="h-11 border border-white/20 text-gray-300 hover:text-white hover:border-white transition-colors uppercase text-xs font-bold tracking-wider disabled:opacity-50"
          >
            Decline
          </button>
          <button
            type="button"
            disabled={isResponding}
            onClick={() => void handleRespond(true)}
            className="h-11 bg-primary text-black hover:bg-primary-hover transition-colors uppercase text-xs font-black tracking-wider disabled:opacity-50"
          >
            Open Receive
          </button>
        </div>
      </div>
    </Modal>
  );
}
