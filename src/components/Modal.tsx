"use client";

import {
  useEffect,
  useId,
  useRef,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cx } from "@/lib/cx";
import { shouldCloseSheet } from "@/lib/sheetSwipe";
import { Button } from "./Button";

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Main action(s), shown right of Close in one footer row. */
  actions?: ReactNode;
};

// Below Tailwind's sm breakpoint the Modal is a bottom sheet (mockup D-Sheet).
const PHONE_QUERY = "(max-width: 639.98px)";

/** A release this long after the last move is a stop, not a flick (ms). */
const STALE_MOVE_MS = 100;

type Drag = {
  pointerId: number;
  startY: number;
  dragY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
};

/**
 * Native <dialog>: focus trap, Esc and top-layer come from the browser.
 *
 * Below sm it is a bottom sheet: full width on the bottom edge, at most the
 * viewport height less 3rem, the body scrolling between a fixed title row
 * and footer. Dragging the handle or title row down closes it past a quarter
 * of its height or on a quick flick (`shouldCloseSheet`), the same as Close;
 * otherwise it springs back. The swipe is an extra: Close and Esc stay, for
 * keyboard and screen reader users (WCAG 2.5.1). From sm up a centred dialog.
 */
export function Modal({ open, onClose, title, children, actions }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const drag = useRef<Drag | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Guards keep this safe when Strict Mode runs the effect twice.
    if (open && !dialog.open) {
      // showModal() focuses the first [autofocus] descendant. React's autoFocus
      // prop never writes that attribute on the client, so set it here.
      dialog.querySelector("[data-modal-close]")?.setAttribute("autofocus", "");
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function moveSheet(dragY: number) {
    const dialog = dialogRef.current;
    if (dialog)
      dialog.style.transform = dragY > 0 ? `translateY(${dragY}px)` : "";
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !window.matchMedia(PHONE_QUERY).matches) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      dragY: 0,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const elapsed = event.timeStamp - current.lastTime;
    if (elapsed > 0) {
      current.velocity = (event.clientY - current.lastY) / elapsed;
    }
    current.lastY = event.clientY;
    current.lastTime = event.timeStamp;
    current.dragY = event.clientY - current.startY;
    moveSheet(current.dragY);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    moveSheet(0);
    if (event.type === "pointercancel") return;
    const stale = event.timeStamp - current.lastTime > STALE_MOVE_MS;
    const close = shouldCloseSheet({
      dragY: current.dragY,
      height: dialogRef.current?.offsetHeight ?? 0,
      velocity: stale ? 0 : current.velocity,
    });
    if (close) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Esc fires "cancel", then "close"; "close" covers both paths.
      onClose={onClose}
      className={cx(
        "m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-0 text-ink shadow-modal backdrop:bg-scrim/40",
        // Bottom sheet: the inner column scrolls, so the dialog clips.
        "max-sm:mb-0 max-sm:max-h-[calc(100dvh-3rem)] max-sm:w-full max-sm:max-w-none max-sm:overflow-hidden max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0",
      )}
    >
      {/* --modal-padding: lets content such as DatePicker's calendar use the
          padding on a phone, where it needs the width. Each part carries it
          (not this column), so the scrolling body clips nothing that spans
          it. */}
      <div className="flex flex-col gap-4 pb-(--modal-padding) [--modal-padding:--spacing(6)] max-sm:max-h-[calc(100dvh-3rem)]">
        {/* The sheet's drag area: handle and title. touch-none keeps the
            browser from scrolling or refreshing the page on a phone swipe. */}
        <div
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="flex flex-col px-(--modal-padding) pt-(--modal-padding) max-sm:touch-none max-sm:pt-2"
        >
          <span
            aria-hidden="true"
            className="mb-4 h-1.5 w-10 self-center rounded-full bg-border-strong sm:hidden"
          />
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
        </div>
        {/* py-1 -my-1: room for the first and last field's focus ring, which
            the scrolling body would clip. */}
        <div className="px-(--modal-padding) max-sm:-my-1 max-sm:min-h-0 max-sm:overflow-y-auto max-sm:py-1">
          {children}
        </div>
        <div
          className={
            actions
              ? "flex flex-wrap justify-end gap-3 px-(--modal-padding) *:grow sm:*:grow-0"
              : "flex justify-end px-(--modal-padding) *:grow sm:*:grow-0"
          }
        >
          <Button variant="secondary" onClick={onClose} data-modal-close="">
            Close
          </Button>
          {actions}
        </div>
      </div>
    </dialog>
  );
}
