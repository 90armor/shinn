"use client";

import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useRepeatTap } from "@/components/repeatTap";

/** How long no line can be pressed after the lines change or a save ends. */
const SETTLE_PAUSE_MS = 1000;

type SettleLinesValue = {
  /** The line being saved (SettleForm's own id), or null. */
  savingId: string | null;
  /** No line takes a press now: one is being saved, or the lines just moved. */
  blocked: boolean;
  /** Runs `save` for a line, unless blocked or the press is a double tap's second. */
  press: (
    id: string,
    form: HTMLElement | null,
    save: () => Promise<void>,
  ) => Promise<void>;
  heading: RefObject<HTMLHeadingElement | null>;
};

// The default lets SettleForm render alone (unit tests).
const SettleLinesContext = createContext<SettleLinesValue>({
  savingId: null,
  blocked: false,
  press: async () => {},
  heading: { current: null },
});

export function useSettleLines(): SettleLinesValue {
  return useContext(SettleLinesContext);
}

/**
 * Around the who-pays-whom card: what its Mark as paid buttons share. One
 * press saves, with no dialog to ask, and a line that goes puts the next
 * one's button under the same finger. So no button takes a press while a save
 * runs, nor for SETTLE_PAUSE_MS after it ends or after the lines change for
 * any reason (a friend's change, an Undo, an expense)
 * (docs/decisions/balance-settle.md › Mark as paid with one press).
 */
export function SettleLines({
  linesKey,
  children,
}: {
  /** The lines as text (from, to, amount, in order): differs when they do. */
  linesKey: string;
  children: ReactNode;
}) {
  // Optimistic: shown from the press until the save's transition is done,
  // which includes the refreshed page.
  const [savingId, showSaving] = useOptimistic<string | null>(null);
  const saving = savingId !== null;
  const inFlight = useRef(false);

  // Each change starts a pause (or starts it again) in the same render that
  // shows it, so a button that moved is never live; the timer ends it.
  const [seen, setSeen] = useState({ linesKey, saving });
  const [changes, setChanges] = useState(0);
  const [rested, setRested] = useState(0);
  if (seen.linesKey !== linesKey || seen.saving !== saving) {
    setSeen({ linesKey, saving });
    if (seen.linesKey !== linesKey || !saving) setChanges(changes + 1);
  }
  const paused = changes !== rested;
  const blocked = saving || paused;
  useEffect(() => {
    const timer = setTimeout(() => setRested(changes), SETTLE_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [changes]);

  // Keyboard: a pressed line that goes, or is folded away, would drop the
  // focus to the page's start. Without scrolling: a tap must not jump.
  const heading = useRef<HTMLHeadingElement>(null);
  const pressed = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const form = pressed.current;
    if (!form || saving) return;
    const focused = document.activeElement;
    if (
      form.getClientRects().length === 0 &&
      (focused === document.body || form.contains(focused))
    ) {
      heading.current?.focus({ preventScroll: true });
    }
    if (!paused) pressed.current = null;
  }, [linesKey, saving, paused]);

  const isRepeatTap = useRepeatTap();
  const press: SettleLinesValue["press"] = async (id, form, save) => {
    if (blocked || inFlight.current || isRepeatTap()) return;
    inFlight.current = true;
    pressed.current = form?.contains(document.activeElement) ? form : null;
    startTransition(() => showSaving(id));
    try {
      await save();
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <SettleLinesContext.Provider value={{ savingId, blocked, press, heading }}>
      {children}
    </SettleLinesContext.Provider>
  );
}

/**
 * Moves the focus to the who-pays-whom heading of the page `from` is on, for
 * a card outside SettleLines that goes when pressed (YouCard). By its page's
 * <main>: a page that was left stays in the document, hidden.
 */
export function focusSettleHeading(from: Element): void {
  from
    .closest("main")
    ?.querySelector<HTMLElement>("[data-settle-heading]")
    ?.focus({ preventScroll: true });
}

/** The card's heading: takes the focus of a pressed line that goes. */
export function SettleHeading({ children }: { children: ReactNode }) {
  const { heading } = useSettleLines();
  return (
    <h2
      ref={heading}
      data-settle-heading=""
      tabIndex={-1}
      className="text-xl font-semibold outline-none"
    >
      {children}
    </h2>
  );
}
