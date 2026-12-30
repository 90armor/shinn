"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cx } from "@/lib/cx";
import {
  moveSheetDrag,
  releaseSheetDrag,
  startSheetDrag,
  type SheetDragState,
} from "@/lib/sheetSwipe";
import { useBackCloses } from "./backButton";
import { Button } from "./Button";
import { CloseIcon } from "./Icons";
import { useDimEdges } from "./useDimEdges";
import { useKeyboardRoom } from "./useKeyboardRoom";
import { usePageStaysStill } from "./usePageStaysStill";

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Main action(s), in the footer row (none: no footer). */
  actions?: ReactNode;
  /**
   * For a dialog there are many of (one per list row): its content is
   * rendered from the first open on, not with the page. Closed again, it
   * stays, as in every Modal.
   */
  lazy?: boolean;
};

// Below Tailwind's sm breakpoint the Modal is a bottom sheet (mockup D-Sheet).
// The same 40rem as the `max-sm:` classes, so layout and swipe switch together.
const PHONE_QUERY = "(width < 40rem)";

/**
 * Native <dialog>: focus trap, Esc and top-layer come from the browser.
 *
 * Below sm it is a bottom sheet, floating 8px from the sides and the bottom
 * (user, 2026-12-29) and at least 3rem from the top, the body scrolling
 * between a fixed title row and footer; with a phone's keyboard up it moves
 * above it and shrinks (`useKeyboardRoom`). Dragging the handle or title row down closes it past a quarter
 * of its height or on a quick flick (`shouldCloseSheet`), the same as Close;
 * otherwise it springs back. It slides in and out by CSS (`.modal`), so
 * `open` and the focus never wait for the motion. The swipe is an extra: the ✕ (named "Close") and
 * Esc stay, for keyboard and screen reader users (WCAG 2.5.1). From sm up a
 * centred dialog. The browser's Back closes it too (`useBackCloses`). The ✕ sits at the end of the title row (user, PR G).
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  actions,
  lazy = false,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const drag = useRef<SheetDragState | null>(null);
  const titleId = useId();
  // Set while rendering, not in an effect: the title must be in the dialog
  // before the effect below calls showModal(), or it would not get the focus.
  const [filled, setFilled] = useState(open || !lazy);
  if (open && !filled) setFilled(true);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Guards keep this safe when Strict Mode runs the effect twice.
    if (open && !dialog.open) {
      // showModal() focuses the first [autofocus] descendant, else the first
      // button (the ✕, which then opens looking chosen). The title takes it: a
      // screen reader starts there, and a phone's keyboard stays down. React's
      // autoFocus prop never writes the attribute on the client, so set it here.
      dialog.querySelector("[data-modal-title]")?.setAttribute("autofocus", "");
      // Left from a closing over the keyboard: it would slide in from there.
      dialog.style.removeProperty("--sheet-bottom");
      dialog.style.removeProperty("--sheet-room");
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
    // Closed mid-drag (Esc, or the page closed it): never reopen half moved.
    if (!open) {
      drag.current = null;
      dialog.style.transform = "";
      dialog.style.transition = "";
    }
  }, [open]);
  // After the effect above: they need the open dialog.
  useKeyboardRoom(dialogRef, open);
  useDimEdges(open);
  usePageStaysStill(open);
  useBackCloses(open, onClose);

  // Next keeps a page that was left, hidden (Activity), and a dialog still
  // modal there blocks every click on the next page. So it closes when its
  // page is hidden (preserving-ui-state.md), and its "close" event runs
  // onClose. A Modal mounted already open would close in dev (Strict Mode runs
  // this once); all of them start closed.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    return () => dialog?.close();
  }, []);

  function moveSheet(dragY: number) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // The sheet stays under the finger; let go, it moves by its transition.
    dialog.style.transition = dragY > 0 ? "none" : "";
    dialog.style.transform = dragY > 0 ? `translateY(${dragY}px)` : "";
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      !window.matchMedia(PHONE_QUERY).matches ||
      // The ✕: a captured pointer would send its click to this row.
      (event.target instanceof Element && event.target.closest("button"))
    ) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = startSheetDrag(
      event.pointerId,
      event.clientY,
      event.timeStamp,
    );
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current = moveSheetDrag(
      drag.current,
      event.pointerId,
      event.clientY,
      event.timeStamp,
    );
    moveSheet(drag.current.dragY);
  }

  // pointerup, pointercancel and lostpointercapture (the browser took the
  // gesture, or the dialog closed under the finger) all end here.
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const outcome = releaseSheetDrag(drag.current, {
      pointerId: event.pointerId,
      time: event.timeStamp,
      height: dialogRef.current?.offsetHeight ?? 0,
      cancelled: event.type !== "pointerup",
    });
    if (outcome === "ignore") return;
    drag.current = null;
    moveSheet(0);
    if (outcome === "close") onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={filled ? titleId : undefined}
      // Esc fires "cancel", then "close"; "close" covers both paths.
      onClose={onClose}
      className={cx(
        // modal: its glass ground and motion (globals.css). The inner column
        // scrolls, so the dialog clips.
        "modal m-auto w-[calc(100%-2rem)] max-w-md overflow-clip rounded-modal border border-border p-0 text-ink shadow-modal backdrop:bg-scrim/30",
        "max-sm:mb-(--sheet-bottom,0.5rem) max-sm:max-h-[calc(var(--sheet-room,calc(100dvh-3.5rem))-var(--edge-top))] max-sm:w-[calc(100%-1rem)] max-sm:max-w-none",
      )}
    >
      {/* --modal-padding: lets content such as DatePicker's calendar use the
          padding on a phone, where it needs the width. Each part carries it
          (not this column), so the scrolling body clips nothing that spans
          it. Its max height is the dialog's less the two 1px borders: on a
          phone its body scrolls, from sm up all of it. Under a phone's sheet
          the buttons stay above the home line. */}
      {filled && (
        <div className="flex flex-col gap-4 pb-(--modal-padding) [--modal-padding:--spacing(6)] max-sm:max-h-[calc(var(--sheet-room,calc(100dvh-3.5rem))-var(--edge-top)-2px)] max-sm:pb-[max(var(--modal-padding),calc(var(--edge-bottom)-0.5rem))] sm:max-h-[calc(100dvh-2.5rem)] sm:overflow-y-auto sm:overscroll-contain">
          {/* The sheet's drag area: handle and title. touch-none keeps the
            browser from scrolling or refreshing the page on a phone swipe. */}
          <div
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            className="flex flex-col px-(--modal-padding) pt-3 max-sm:touch-none max-sm:pt-2"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-10 self-center rounded-full bg-border-strong sm:hidden"
            />
            <div className="flex items-start justify-between gap-2">
              <h2
                id={titleId}
                tabIndex={-1}
                data-modal-title=""
                className="min-w-0 py-2 text-lg font-semibold break-words outline-none"
              >
                {title}
              </h2>
              {/* -mr-3: the icon lines up with the content's right edge, and the
                button is 12px from the right, as the row's pt-3 is from the
                top. */}
              <Button
                variant="quiet"
                aria-label="Close"
                title="Close"
                onClick={onClose}
                data-modal-close=""
                size="icon"
                className="-mr-3 shrink-0"
              >
                <CloseIcon />
              </Button>
            </div>
          </div>
          {/* py-1 -my-1: room for the first and last field's focus ring, which
            the scrolling body would clip. */}
          <div
            data-modal-body=""
            className="px-(--modal-padding) max-sm:-my-1 max-sm:min-h-0 max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:py-1"
          >
            {children}
          </div>
          {actions && (
            <div className="flex flex-wrap justify-end gap-3 px-(--modal-padding) *:grow sm:*:grow-0">
              {actions}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
