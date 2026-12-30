"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useBackCloses } from "./backButton";
import { usePageStaysStill } from "./usePageStaysStill";
import { Button } from "./Button";
import { CloseIcon } from "./Icons";

export type DrawerProps = {
  /** For the opener's `aria-controls`. */
  id?: string;
  open: boolean;
  onClose: () => void;
  /** The dialog's accessible name (it has no visible title). */
  label: string;
  children: ReactNode;
};

/**
 * A full-height panel from the left edge on native <dialog>, like Modal:
 * focus trap, Esc and top layer come from the browser. Closes on Esc, the
 * ✕ (named "Close menu"; top right, beside the nav's logo, mockup D-Menu) or
 * a click on the backdrop, and on the browser's Back (`useBackCloses`). A link
 * inside is a DialogLink.
 */
export function Drawer({ id, open, onClose, label, children }: DrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Guards keep this safe when Strict Mode runs the effect twice.
    if (open && !dialog.open) {
      // As in Modal, focus must not start on the ✕. No visible title here, so
      // the panel takes it (React's autoFocus never writes the attribute that
      // showModal() looks for).
      dialog
        .querySelector("[data-drawer-panel]")
        ?.setAttribute("autofocus", "");
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useBackCloses(open, onClose);
  usePageStaysStill(open);

  // The dialog has no padding and its panel fills it, so a click whose
  // target is the dialog itself landed on the ::backdrop.
  function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-label={label}
      // Esc fires "cancel", then "close"; "close" covers both paths.
      onClose={onClose}
      onClick={closeOnBackdrop}
      className="m-0 h-dvh max-h-none w-[calc(300px+var(--edge-left))] max-w-[85vw] border-r border-border bg-paper p-0 text-ink shadow-modal backdrop:bg-scrim/40"
    >
      <div
        tabIndex={-1}
        data-drawer-panel=""
        className="relative flex h-full flex-col gap-4 overflow-y-auto overscroll-contain p-4 pl-[calc(1rem+var(--edge-left))] pt-[calc(1rem+var(--edge-top))] pb-[max(1rem,var(--edge-bottom))] outline-none"
      >
        <Button
          variant="quiet"
          aria-label="Close menu"
          title="Close menu"
          onClick={onClose}
          data-drawer-close=""
          size="icon"
          className="absolute top-[calc(1rem+var(--edge-top))] right-4"
        >
          <CloseIcon />
        </Button>
        {children}
      </div>
    </dialog>
  );
}
