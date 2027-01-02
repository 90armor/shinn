"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useBackCloses } from "./backButton";
import { useDimEdges } from "./useDimEdges";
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
 * A tall glass panel at the left on native <dialog>, like Modal (it floats 8px
 * from the edges, and from the bottom as a phone's sheet does, `--sheet-gap`):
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

  // After the effect above: it needs the open dialog.
  useDimEdges(dialogRef, open);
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
      className="glass-panel mt-[calc(0.5rem+var(--edge-top))] mb-0 ml-[max(0.5rem,var(--edge-left))] h-[calc(100dvh-0.5rem-var(--edge-top)-var(--sheet-gap))] max-h-none w-[300px] max-w-[85vw] overflow-clip rounded-modal border-0 p-0 text-ink forced-colors:border backdrop:bg-scrim/30"
    >
      {/* The panel takes the focus and holds the ✕ first, so Tab goes to it;
          only the box after it scrolls, so the ✕ stays. */}
      <div
        tabIndex={-1}
        data-drawer-panel=""
        className="relative h-full outline-none"
      >
        <Button
          variant="glass"
          aria-label="Close menu"
          title="Close menu"
          onClick={onClose}
          data-drawer-close=""
          size="icon"
          className="absolute top-4 right-4 z-10"
        >
          <CloseIcon />
        </Button>
        {/* scroll-pt: a row that Tab scrolls to stops below the ✕. */}
        <div className="flex h-full scroll-pt-17 flex-col gap-4 overflow-y-auto overscroll-contain p-4 pb-6">
          {children}
        </div>
      </div>
    </dialog>
  );
}
