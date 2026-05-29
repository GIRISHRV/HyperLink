"use client";

import ConfirmActionModal from "./confirm-action-modal";
import { useTranslations } from "next-intl";

interface ConfirmCancelModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  transferType?: "sending" | "receiving";
}

export default function ConfirmCancelModal({
  isOpen,
  onConfirm,
  onCancel,
  transferType = "sending",
}: ConfirmCancelModalProps) {
  const t = useTranslations("common");
  return (
    <ConfirmActionModal
      isOpen={isOpen}
      onConfirm={onConfirm}
      onCancel={onCancel}
      title="Cancel Transfer?"
      ariaLabel="Cancel Transfer"
      variant="warning"
      confirmIcon="cancel"
      confirmText="Cancel Transfer"
      cancelText="Keep Transferring"
      confirmTestId="confirm-cancel-btn"
      description={
        <>
          Are you sure you want to cancel this file transfer? The{" "}
          {transferType === "sending" ? "receiver" : "sender"} will be notified and the transfer
          will be marked as <span className="text-orange-400 font-semibold">{t("cancelled")}</span>.
        </>
      }
    />
  );
}
