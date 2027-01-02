"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cx } from "@/lib/cx";
import { useBackCloses } from "./backButton";
import { Button } from "./Button";
import { CloseIcon } from "./Icons";
import { useDimEdges } from "./useDimEdges";
import { useKeyboardRoom } from "./useKeyboardRoom";
import { usePageStaysStill } from "./usePageStaysStill";
import { useSheetDrag } from "./useSheetDrag";

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Main action(s), in the footer row (none: no footer). */
  actions?: ReactNode;
  /**
   * Asks "sure?" (Delete expense?): a small card in the middle of the window,
   * on a phone too, with its words centred and no handle, swipe or ✕, so
   * `actions` must hold a Cancel, then the red action. It can turn on while
   * the dialog is open (a view of it). To close as the card it is, keep that
   * view in `onClose` and set the first one on opening.
   */
  confirm?: boolean;
  /**
   * For something long to read (a member's details), never a form: on a phone,
   * when the content would fill most of the window, the sheet opens at half
   * height and is pulled up to full. Shorter content keeps its own height.
   */
  pullUp?: boolean;
  /**
   * For a dialog there are many of (one per list row): its content is
   * rendered from the first open on, not with the page. Closed again, it
   * stays, as in every Modal.
   */
  lazy?: boolean;
};

/**
 * Native <dialog>: focus trap, Esc and top-layer come from the browser.
 *
 * Below sm it is a bottom sheet, floating 8px from the sides and `--sheet-gap`
 * (globals.css) from the bottom, and at least 3rem from the top, the body scrolling
 * between a fixed title row and footer; with a phone's keyboard up it moves
 * above it and shrinks (`useKeyboardRoom`). Dragging the handle or title row down closes it past a quarter
 * of its height or on a quick flick (`shouldCloseSheet`), the same as Close;
 * otherwise it springs back. With `pullUp` a long one also has a half and a full
 * height (`useSheetDrag`). It slides in and out by CSS (`.modal`), so
 * `open` and the focus never wait for the motion. The swipe is an extra: the ✕ (named "Close") and
 * Esc stay, for keyboard and screen reader users (WCAG 2.5.1). From sm up a
 * centred dialog, its body scrolling the same way. `confirm` is a small centred card at every width. The browser's Back closes it too (`useBackCloses`). The ✕ sits at the end of the title row (user, PR G).
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  actions,
  confirm = false,
  pullUp = false,
  lazy = false,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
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
      // Left from a closing at full height: it would shrink while it slides in.
      delete dialog.dataset.level;
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  // After the effect above: they need the open dialog.
  const dragHandlers = useSheetDrag(dialogRef, {
    open,
    pullUp,
    disabled: confirm,
    onClose,
  });
  useKeyboardRoom(dialogRef, open);
  useDimEdges(dialogRef, open);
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

  return (
    <dialog
      ref={dialogRef}
      data-confirm={confirm ? "" : undefined}
      aria-labelledby={filled ? titleId : undefined}
      // Esc fires "cancel", then "close"; "close" covers both paths.
      onClose={onClose}
      className={cx(
        // glass-panel: its ground and edge; modal: its motion (globals.css). The inner column
        // scrolls, so the dialog clips.
        "modal glass-panel m-auto overflow-clip border-0 p-0 text-ink forced-colors:border backdrop:bg-scrim/30",
        confirm
          ? "w-[calc(100%-3rem)] max-w-80 rounded-card"
          : "w-[calc(100%-2rem)] max-w-md rounded-modal max-sm:mb-(--sheet-bottom,var(--sheet-gap)) max-sm:max-h-[calc(var(--sheet-room,calc(100dvh-3rem-var(--sheet-gap)))-var(--edge-top))] max-sm:w-[calc(100%-1rem)] max-sm:max-w-none",
      )}
    >
      {/* --modal-padding: lets content such as DatePicker's calendar use the
          padding on a phone, where it needs the width. Each part carries it
          (not this column), so the scrolling body clips nothing that spans
          it. Its max height is the dialog's less the two 1px borders of
          forced colors: its body scrolls under the title row, except in a
          confirm card, where all of it does. */}
      {filled && (
        <div
          {...dragHandlers}
          data-modal-column=""
          className={cx(
            "flex flex-col gap-4 pb-(--modal-padding)",
            confirm
              ? "max-h-[calc(100dvh-2.5rem-var(--edge-top)-var(--edge-bottom))] overflow-y-auto overscroll-contain text-center text-balance [--modal-padding:--spacing(5)]"
              : "[--modal-padding:--spacing(6)] max-sm:max-h-[calc(var(--sheet-room,calc(100dvh-3rem-var(--sheet-gap)))-var(--edge-top)-2px)] sm:max-h-[calc(100dvh-2.5rem)]",
          )}
        >
          {/* The sheet's drag area: handle and title. touch-none keeps the
            browser from scrolling or refreshing the page on a phone swipe. */}
          <div
            data-modal-header=""
            className={cx(
              "flex flex-col px-(--modal-padding)",
              // The title row starts 14px down at every width: on a phone the
              // handle and its gaps (6 + 4 + 4) take that room.
              confirm ? "pt-3" : "pt-3.5 max-sm:touch-none max-sm:pt-1.5",
            )}
          >
            {!confirm && (
              <span
                aria-hidden="true"
                className="mb-1 h-1 w-14 self-center rounded-full bg-border-strong sm:hidden"
              />
            )}
            <div className="flex items-start justify-between gap-2">
              <h2
                id={titleId}
                tabIndex={-1}
                data-modal-title=""
                onKeyDown={scrollBodyByKey}
                className={cx(
                  "min-w-0 text-lg font-semibold break-words outline-none",
                  confirm ? "grow pt-2" : "py-2",
                )}
              >
                {title}
              </h2>
              {/* Glass, like the buttons at the top of a phone's page. -mr-2.5:
                14px from the side, as from the top, so it follows the round corner. */}
              {!confirm && (
                <Button
                  variant="glass"
                  aria-label="Close"
                  title="Close"
                  onClick={onClose}
                  data-modal-close=""
                  size="icon"
                  className="-mr-2.5 shrink-0"
                >
                  <CloseIcon />
                </Button>
              )}
            </div>
          </div>
          {/* py-1 -my-1: room for the first and last field's focus ring, which
            the scrolling body would clip. */}
          <div
            data-modal-body=""
            className={cx(
              "px-(--modal-padding)",
              !confirm &&
                "-my-1 min-h-0 overflow-y-auto overscroll-contain py-1",
            )}
          >
            {children}
          </div>
          {actions && (
            <div
              className={cx(
                "flex flex-wrap justify-end gap-3 px-(--modal-padding) *:grow",
                // Two halves; one under the other when the words need it.
                confirm ? "*:basis-24" : "sm:*:grow-0",
              )}
            >
              {actions}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

/**
 * An opened dialog has its focus on the title, beside the box that scrolls, so
 * the browser's own scroll keys would do nothing there, or move the page.
 */
function scrollBodyByKey(event: KeyboardEvent<HTMLHeadingElement>) {
  const body = event.currentTarget
    .closest("dialog")
    ?.querySelector("[data-modal-body]");
  if (!body || event.altKey || event.ctrlKey || event.metaKey) return;
  const page = body.clientHeight * 0.9;
  const by = {
    ArrowDown: 40,
    ArrowUp: -40,
    PageDown: page,
    PageUp: -page,
    " ": event.shiftKey ? -page : page,
    End: body.scrollHeight,
    Home: -body.scrollHeight,
  }[event.key];
  if (by === undefined) return;
  event.preventDefault();
  body.scrollBy({ top: by });
}
