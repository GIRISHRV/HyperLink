"use client";

import ConfirmActionModal from "./confirm-action-modal";
import { useTranslations } from "next-intl";

interface ConfirmLeaveModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmLeaveModal({ isOpen, onConfirm, onCancel }: ConfirmLeaveModalProps) {
  const t = useTranslations("common");
  return (
    <ConfirmActionModal
      isOpen={isOpen}
      onConfirm={onConfirm}
      onCancel={onCancel}
      title="Transfer In Progress"
      ariaLabel="Transfer In Progress"
      backdropAriaLabel="Close transfer in progress dialog"
      variant="danger"
      confirmIcon="exit_to_app"
      confirmText="Leave"
      cancelText="Stay"
      confirmTestId="confirm-leave-btn"
      description={
        <>
          A file transfer is currently active. If you leave this page, the transfer will be{" "}
          <span className="text-red-400 font-semibold">{t("cancelled")}</span> and marked as failed.
        </>
      }
    />
  );
}
