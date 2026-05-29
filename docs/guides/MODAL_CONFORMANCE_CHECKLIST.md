# Modal Conformance Checklist

Date: 2026-04-15
Scope: HyperLink web app modal/dialog surfaces.

## Primitive Contract

All modal-like UI surfaces must use the shared [apps/web/src/components/ui/modal.tsx](../../apps/web/src/components/ui/modal.tsx) primitive.

Required contract:

- `role="dialog"` and `aria-modal="true"` are provided by the primitive.
- Escape key closes dialog when `onClose` is provided.
- Focus is moved into modal on open and restored on close.
- Focus is trapped while modal is open.
- Backdrop close behavior is explicit (`closeOnBackdrop` + `onClose`).
- Body scrolling is locked while modal is open.

## Conformance Checks

Run this checklist when adding/updating a modal:

1. Keyboard only:
   - Open modal using keyboard.
   - Verify initial focus lands inside modal.
   - Verify `Tab`/`Shift+Tab` cycles within modal.
   - Verify `Escape` closes modal when closable.
2. Screen reader:
   - Verify modal announces as a dialog.
   - Verify dialog title/label is meaningful via `ariaLabel`.
3. Pointer:
   - Verify backdrop closes dialog only when intended.
   - Verify close button has an `aria-label`.
4. Layout:
   - Verify no clipping at 320px, 375px, 768px, 1024px.
   - Verify long labels and IDs wrap or truncate intentionally.
5. Regression:
   - Verify opening/closing modal does not shift page scroll unexpectedly.

## Standardized Modal Surfaces

The following are aligned to the shared primitive:

- [apps/web/src/components/confirm-cancel-modal.tsx](../../apps/web/src/components/confirm-cancel-modal.tsx)
- [apps/web/src/components/confirm-leave-modal.tsx](../../apps/web/src/components/confirm-leave-modal.tsx)
- [apps/web/src/components/file-offer-prompt.tsx](../../apps/web/src/components/file-offer-prompt.tsx)
- [apps/web/src/components/password-modal.tsx](../../apps/web/src/components/password-modal.tsx)
- [apps/web/src/components/command-palette-modal.tsx](../../apps/web/src/components/command-palette-modal.tsx)
- [apps/web/src/components/keyboard-shortcuts-modal.tsx](../../apps/web/src/components/keyboard-shortcuts-modal.tsx)
- [apps/web/src/components/file-preview-modal.tsx](../../apps/web/src/components/file-preview-modal.tsx)
- [apps/web/src/components/qr-code-modal.tsx](../../apps/web/src/components/qr-code-modal.tsx)
- [apps/web/src/components/qr-scanner-modal.tsx](../../apps/web/src/components/qr-scanner-modal.tsx)
- [apps/web/src/components/transfer-details-modal.tsx](../../apps/web/src/components/transfer-details-modal.tsx)
