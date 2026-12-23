"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { cx } from "@/lib/cx";

/** How many lines a folded list shows. */
export const FOLDED_ROWS = 3;

/**
 * How many of `total` lines show. One more than FOLDED_ROWS is not folded:
 * the "Show all" button would take the room of the one line it hides.
 */
export function shownCount(total: number, expanded: boolean): number {
  return expanded || total <= FOLDED_ROWS + 1 ? total : FOLDED_ROWS;
}

export type FoldedListProps = {
  /** Names the list for screen readers. */
  label: string;
  rows: readonly { key: string; content: ReactNode }[];
};

/**
 * The who-pays-whom lines, and the expenses in a member's detail: a long list shows its first FOLDED_ROWS and "Show
 * all N"; opened, all of them and "Show fewer".
 *
 * Folded lines stay rendered and are `hidden`, so one that is folded while it
 * saves loses nothing.
 */
export function FoldedList({ label, rows }: FoldedListProps) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const button = useRef<HTMLDivElement>(null);
  const justFolded = useRef(false);
  const shown = shownCount(rows.length, expanded);
  const foldable = shownCount(rows.length, false) < rows.length;

  // Show fewer takes away the lines above the button, which can leave it off
  // the screen: bring it back once they are gone.
  useEffect(() => {
    if (expanded || !justFolded.current) return;
    justFolded.current = false;
    button.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  return (
    <div className="flex flex-col border-t border-border">
      <ul id={id} aria-label={label} className="flex flex-col">
        {rows.map(({ key, content }, index) => (
          <li
            key={key}
            hidden={index >= shown}
            className={cx(
              "flex min-h-14 items-center gap-2 border-b border-border py-2 sm:gap-3",
              // The card's edge is enough, unless the button follows.
              !foldable && "last:border-b-0",
            )}
          >
            {content}
          </li>
        ))}
      </ul>
      {foldable && (
        // -mb-2: the button's own height already leaves room under its words.
        <div ref={button} className="-mb-2 flex pt-1">
          <Button
            variant="ghost"
            className="w-full"
            aria-controls={id}
            onClick={() => {
              justFolded.current = expanded;
              setExpanded(!expanded);
            }}
          >
            {expanded ? "Show fewer" : `Show all ${rows.length}`}
          </Button>
        </div>
      )}
    </div>
  );
}
