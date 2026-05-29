"use client";

import { Modal } from "@/components/ui/modal";

export interface ConfirmActionModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  title: string;
  description: React.ReactNode;
  confirmText: string;
  cancelText?: string;
  confirmIcon?: string;
  variant?: "warning" | "danger" | "info";
  ariaLabel?: string;
  backdropAriaLabel?: string;
  confirmTestId?: string;
  cancelTestId?: string;
}

export default function ConfirmActionModal({
  isOpen,
  onConfirm,
  onCancel,
  title,
  description,
  confirmText,
  cancelText = "Cancel",
  confirmIcon,
  variant = "warning",
  ariaLabel = "Confirm Action",
  backdropAriaLabel,
  confirmTestId,
  cancelTestId,
}: ConfirmActionModalProps) {
  if (!isOpen) return null;

  const colorConfig = {
    warning: {
      iconColor: "text-orange-400",
      iconBg: "bg-orange-500/20 border-orange-500/30",
      btnBg: "bg-orange-600 hover:bg-orange-500",
    },
    danger: {
      iconColor: "text-red-400",
      iconBg: "bg-red-500/20 border-red-500/30",
      btnBg: "bg-red-600 hover:bg-red-500",
    },
    info: {
      iconColor: "text-blue-400",
      iconBg: "bg-blue-500/20 border-blue-500/30",
      btnBg: "bg-blue-600 hover:bg-blue-500",
    },
  };

  const currentTheme =
    variant === "danger"
      ? colorConfig.danger
      : variant === "info"
        ? colorConfig.info
        : colorConfig.warning;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      showCloseButton={false}
      ariaLabel={ariaLabel}
      backdropAriaLabel={backdropAriaLabel}
      containerClassName="fixed inset-0 z-[100] flex items-center justify-center"
      backdropClassName="absolute inset-0 bg-black/70 backdrop-blur-sm"
      contentClassName="relative bg-surface border border-white/10 rounded-none shadow-2xl w-full max-w-md mx-4 overflow-hidden animate-in fade-in zoom-in-95 duration-200"
    >
      {/* Accent bar */}
      <div className="h-1 w-full bg-gradient-to-r from-bauhaus-red via-primary to-bauhaus-blue" />

      {/* Content */}
      <div className="p-6 flex flex-col items-center text-center gap-4">
        {/* Warning icon */}
        <div
          className={`w-16 h-16 rounded-full flex items-center justify-center border ${currentTheme.iconBg}`}
        >
          <span className={`material-symbols-outlined text-3xl ${currentTheme.iconColor}`}>
            {"warning"}
          </span>
        </div>

        <div className="space-y-2">
          <h3 className="text-xl font-bold text-white">{title}</h3>
          <div className="text-gray-400 text-sm leading-relaxed">{description}</div>
        </div>
      </div>

      {/* Actions */}
      <div className="px-6 py-4 bg-black/30 flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={onCancel}
          data-testid={cancelTestId}
          className="flex-1 h-11 bg-white/10 hover:bg-white/20 text-white rounded font-bold text-sm uppercase tracking-wider transition-colors"
        >
          {cancelText}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          data-testid={confirmTestId}
          className={`flex-1 h-11 ${currentTheme.btnBg} text-white rounded font-bold text-sm uppercase tracking-wider transition-colors flex items-center justify-center gap-2`}
        >
          {confirmIcon && <span className="material-symbols-outlined text-lg">{confirmIcon}</span>}
          {confirmText}
        </button>
      </div>
    </Modal>
  );
}
