/** What dialogHistory needs of the browser, so unit tests can stand in for it. */
export type HistoryPort = {
  /** The address now. */
  href: () => string;
  /** Whether the history entry we are on carries a dialog's mark. */
  marked: () => boolean;
  /** Adds an entry with the same address and the mark. */
  push: () => void;
  /** Writes the mark on the entry we are on. */
  mark: () => void;
  /** Asks for a step back; it happens later, with a popstate. */
  back: () => void;
  later: (run: () => void, ms: number) => void;
};

/**
 * Long past any real step back, also on a slow phone: then it is not coming.
 * One that came later still would reach Next, which redraws the page.
 */
const STEP_LOST_MS = 3000;

/**
 * Makes the browser's Back close an open dialog instead of leaving the page.
 * An open dialog has a history entry of its own, with the page's address. Back
 * takes that entry off and closes the dialog; closed any other way (✕, Esc, a
 * swipe, a save), we step back off it ourselves, so no Back press is left that
 * does nothing. docs/decisions/forms-and-pages.md › Back closes a dialog.
 */
export function createDialogHistory(port: HistoryPort) {
  /** The open dialogs' own ways to close, the newest last. */
  const dialogs: (() => void)[] = [];
  /**
   * The address our entry was added on; null: we are not on one. In memory,
   * because a refresh by Next writes over the entry's state, mark included.
   */
  let entry: string | null = null;
  /** Our own step back, on its way. `ours`: Next must not see it. */
  let step: { ours: boolean; then?: () => void } | null = null;

  function add() {
    port.push();
    entry = port.href();
  }

  function stepBack(ours: boolean, then?: () => void) {
    const mine = { ours, then };
    step = mine;
    entry = null;
    port.back();
    // Another navigation can cancel it: don't wait for ever, or the next real
    // Back would be taken for it.
    port.later(() => {
      if (step === mine) finishStep();
    }, STEP_LOST_MS);
  }

  function finishStep() {
    const then = step?.then;
    step = null;
    if (then) then();
    // Opened while we were stepping back.
    else if (dialogs.length > 0) add();
  }

  /** Our entry, with no dialog any more: off it. */
  function settle() {
    if (dialogs.length > 0 || step !== null || entry === null) return;
    // The page changed by itself with the dialog open (Create group finished
    // under the Menu): a step back would leave the new page.
    if (entry === port.href()) stepBack(true);
    else entry = null;
  }

  return {
    /** A dialog opened. Returns what to call once it is closed. */
    opened(close: () => void): () => void {
      dialogs.push(close);
      if (entry === null && step === null) add();
      return () => {
        dialogs.splice(dialogs.indexOf(close), 1);
        // Not at once: another dialog may open in the same moment and take
        // the entry over (Repeat… to Add expense).
        port.later(settle, 0);
      };
    },

    /** Back or Forward was pressed, or our step back came. True: hide it from Next. */
    popped(): boolean {
      if (step !== null) {
        const { ours } = step;
        finishStep();
        return ours;
      }
      if (port.marked()) {
        // Forward, or Back from another page, onto the entry of a dialog that
        // is gone. Next sees both moves: the page may be another one.
        if (dialogs.length === 0) stepBack(false);
        return false;
      }
      const samePage = entry === port.href();
      entry = null;
      if (!samePage) return false;
      dialogs.at(-1)?.();
      return true;
    },

    /**
     * Before going to another page from inside a dialog: steps off its entry,
     * then calls `go`. False when there is nothing to step off: go yourself.
     */
    leaveFirst(go: () => void): boolean {
      if (step !== null) step.then = go;
      else if (entry !== null && entry === port.href()) stepBack(true, go);
      else return false;
      return true;
    },

    /** An open dialog was drawn again, perhaps by a refresh that dropped the mark. */
    rendered() {
      if (step === null && entry === port.href() && !port.marked()) port.mark();
    },

    /** The page has loaded: a reload with a dialog open starts on its entry. */
    started() {
      if (dialogs.length === 0 && step === null && port.marked())
        stepBack(false);
    },
  };
}
