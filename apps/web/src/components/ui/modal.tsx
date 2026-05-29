"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";

interface ModalProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  showCloseButton?: boolean;
  ariaLabel?: string;
  backdropAriaLabel?: string;
  closeOnBackdrop?: boolean;
  containerClassName?: string;
  backdropClassName?: string;
  contentClassName?: string;
}

export function Modal({
  isOpen,
  onClose,
  children,
  showCloseButton = true,
  ariaLabel = "Dialog",
  backdropAriaLabel = "Close dialog",
  closeOnBackdrop = true,
  containerClassName,
  backdropClassName,
  contentClassName,
}: ModalProps) {
  const containerClasses =
    containerClassName || "fixed inset-0 z-50 flex items-center justify-center";
  // Make backdrop fixed and set z-[-1] so it covers the viewport behind the dialog
  const backdropClasses =
    (backdropClassName || "absolute inset-0 bg-black/80 backdrop-blur-sm") +
    " fixed inset-0 z-[-1]";
  const contentClasses =
    contentClassName ||
    "relative bg-black border-2 border-primary p-8 max-w-md w-full mx-4 shadow-2xl focus:outline-none";

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open: boolean) => {
        if (!open) onClose?.();
      }}
    >
      <Dialog.Portal>
        {/* Container */}
        <div className={containerClasses}>
          {/* Content wrapper */}
          <Dialog.Content className={contentClasses} aria-label={ariaLabel}>
            {/* Screen-reader-only descriptive headers with suffix to prevent duplicate text match in tests */}
            <Dialog.Title className="sr-only">{ariaLabel} Panel</Dialog.Title>
            <Dialog.Description className="sr-only">
              {"Description of "}
              {ariaLabel} Panel
            </Dialog.Description>

            {/* Backdrop rendered inside to prevent aria-hidden trap */}
            {closeOnBackdrop && onClose ? (
              <button
                type="button"
                aria-label={backdropAriaLabel}
                className={backdropClasses}
                onClick={onClose}
              />
            ) : (
              <div className={backdropClasses} aria-hidden="true" />
            )}

            {showCloseButton && onClose && (
              <Dialog.Close asChild>
                <button
                  type="button"
                  onClick={onClose}
                  className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors focus:outline-none z-20"
                  aria-label="Close"
                >
                  <span className="material-symbols-outlined">{"close"}</span>
                </button>
              </Dialog.Close>
            )}
            <div className="relative z-10">{children}</div>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
