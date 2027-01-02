"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent,
  type RefObject,
} from "react";
import { SWIPE_SLOP_PX } from "@/lib/scrollRoom";
import {
  moveSheetDrag,
  opensAtHalf,
  releaseSheetDrag,
  sheetUnderFinger,
  startSheetDrag,
  type SheetDragState,
  type SheetLevel,
} from "@/lib/sheetSwipe";

// Below Tailwind's sm breakpoint a Modal is a bottom sheet. The same 40rem as
// its `max-sm:` classes, so layout and swipe switch together.
export const PHONE_QUERY = "(width < 40rem)";

type Drag = SheetDragState & {
  level: SheetLevel;
  /** The px the top moves from half to full. */
  range: number;
  height: number;
};

/**
 * A Modal's drag on a phone. Its handle and title row drag it down to close
 * it. With `pullUp`, a sheet whose content fills most of the window opens at
 * half height, and a finger anywhere on it pulls it up to full and back; at
 * full its body scrolls, and only a pull down from the body's top moves it.
 *
 * Written on the dialog, for globals.css: `data-level` (where it rests),
 * `--pull` (0 at half, 1 at full, while a finger holds it), `--dim` (the
 * page's dimming, less as it goes down) and `data-dragging`.
 */
export function useSheetDrag(
  dialogRef: RefObject<HTMLDialogElement | null>,
  {
    open,
    pullUp,
    disabled,
    onClose,
  }: {
    open: boolean;
    pullUp: boolean;
    disabled: boolean;
    onClose: () => void;
  },
) {
  const drag = useRef<Drag | null>(null);
  // A finger down: a tap, a scroll or a drag, not known yet.
  const touch = useRef<{
    id: number;
    x: number;
    y: number;
    header: boolean;
  } | null>(null);

  const letGo = useCallback(() => {
    drag.current = null;
    touch.current = null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.style.transform = "";
    dialog.style.transition = "";
    dialog.style.removeProperty("--pull");
    dialog.style.removeProperty("--dim");
    delete dialog.dataset.dragging;
  }, [dialogRef]);

  // Runs after Modal's own effect, so an open dialog can be measured.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Closed mid-drag (Esc, or the page closed it): never reopen half moved.
    // The level stays: the closed sheet still slides out.
    if (!open) return letGo();
    delete dialog.dataset.level;
    if (!pullUp || !window.matchMedia(PHONE_QUERY).matches) return;
    const body = dialog.querySelector("[data-modal-body]");
    if (!body) return;
    const content = dialog.offsetHeight + body.scrollHeight - body.clientHeight;
    if (opensAtHalf(content, window.innerHeight)) dialog.dataset.level = "half";
  }, [dialogRef, open, pullUp, letGo]);

  // At full, a pull down from the body's top is ours: stopped before the
  // browser takes it for a scroll. React's own touchmove listener is passive.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open || !pullUp) return;
    function onTouchMove(event: TouchEvent) {
      const start = touch.current;
      if (!event.cancelable || event.touches.length !== 1) return;
      if (drag.current) return event.preventDefault();
      if (
        !start ||
        start.header ||
        levelOf(dialog) !== "full" ||
        !atTop(dialog)
      )
        return;
      const x = event.touches[0].clientX - start.x;
      const y = event.touches[0].clientY - start.y;
      if (y > 1 && y > Math.abs(x)) event.preventDefault();
    }
    dialog.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => dialog.removeEventListener("touchmove", onTouchMove);
  }, [dialogRef, open, pullUp]);

  /** From `y`, where the finger took hold. */
  function start(event: PointerEvent, y: number) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const level = levelOf(dialog);
    // Without the transition, or the two tops would be read on their way.
    dialog.style.transition = "none";
    let range = 0;
    if (level) {
      dialog.style.setProperty("--pull", "1");
      range = -dialog.offsetTop;
      dialog.style.setProperty("--pull", "0");
      range += dialog.offsetTop;
    }
    const height = dialog.offsetHeight;
    dialog.dataset.dragging = "";
    drag.current = {
      ...startSheetDrag(event.pointerId, y, event.timeStamp),
      level,
      range,
      height,
    };
  }

  function draw({ level, dragY, range, height }: Drag) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const { pull, down } = sheetUnderFinger(level, dragY, range);
    // The sheet stays under the finger; let go, it moves by its transition.
    if (level) dialog.style.setProperty("--pull", String(pull));
    dialog.style.transform = down > 0 ? `translateY(${down}px)` : "";
    dialog.style.setProperty(
      "--dim",
      String(height > 0 ? Math.max(0, 1 - down / height) : 1),
    );
  }

  function onPointerDown(event: PointerEvent) {
    // A second finger is not a drag, and ends no drag of the first.
    if (!event.isPrimary) {
      touch.current = null;
      return;
    }
    if (
      disabled ||
      event.button !== 0 ||
      !(event.target instanceof Element) ||
      !window.matchMedia(PHONE_QUERY).matches
    ) {
      return;
    }
    const header = event.target.closest("[data-modal-header]");
    // Not from the ✕: a captured pointer would send its click to the row. On
    // the body not the mouse either: it selects text, and has a wheel.
    if (
      header
        ? event.target.closest("button")
        : event.pointerType === "mouse" || !levelOf(dialogRef.current)
    ) {
      return;
    }
    header?.setPointerCapture(event.pointerId);
    touch.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      header: header !== null,
    };
  }

  function onPointerMove(event: PointerEvent) {
    const down = touch.current;
    if (!drag.current && down?.id === event.pointerId) {
      const x = event.clientX - down.x;
      const y = event.clientY - down.y;
      if (down.header) {
        if (y === 0) return;
        start(event, down.y);
      } else {
        if (Math.hypot(x, y) < SWIPE_SLOP_PX) return;
        const dialog = dialogRef.current;
        const ours =
          Math.abs(y) > Math.abs(x) &&
          (levelOf(dialog) === "half" || (y > 0 && atTop(dialog)));
        if (ours) start(event, event.clientY);
      }
      touch.current = null;
    }
    if (!drag.current) return;
    drag.current = {
      ...drag.current,
      ...moveSheetDrag(
        drag.current,
        event.pointerId,
        event.clientY,
        event.timeStamp,
      ),
    };
    draw(drag.current);
  }

  // pointerup, pointercancel and lostpointercapture (the browser took the
  // gesture, or the dialog closed under the finger) all end here.
  function onPointerEnd(event: PointerEvent) {
    if (touch.current?.id === event.pointerId) touch.current = null;
    if (!drag.current) return;
    const { level, range, height } = drag.current;
    const outcome = releaseSheetDrag(
      drag.current,
      {
        pointerId: event.pointerId,
        time: event.timeStamp,
        height,
        cancelled: event.type !== "pointerup",
      },
      level,
      range,
    );
    if (outcome === "ignore") return;
    const dialog = dialogRef.current;
    if (dialog && level) {
      if (outcome === "half" || outcome === "full")
        dialog.dataset.level = outcome;
      // It closes from half: that is where the finger has it.
      if (outcome === "close") dialog.dataset.level = "half";
    }
    letGo();
    if (outcome === "close") onClose();
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onLostPointerCapture: onPointerEnd,
  };
}

function levelOf(dialog: HTMLDialogElement | null): SheetLevel {
  const level = dialog?.dataset.level;
  return level === "half" || level === "full" ? level : null;
}

/** Whether the body is scrolled to its start (iOS can bounce past it). */
function atTop(dialog: HTMLDialogElement | null): boolean {
  return (dialog?.querySelector("[data-modal-body]")?.scrollTop ?? 0) <= 0;
}
