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
 * The who-pays-whom lines: a long list shows its first FOLDED_ROWS and "Show
 * all N"; opened, all of them and "Show fewer".
 *
 * Like Tabs' closed panels, folded lines stay rendered and are `hidden`, so a
 * line's Mark as paid form keeps its state and a late error still reopens its
 * Modal. A Modal open inside a folded line would be drawn nowhere while the
 * page is inert, so the list opens then: when the Modal opens there, or when
 * a refresh moves its line past the shown ones.
 */
export function FoldedList({ label, rows }: FoldedListProps) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const justFolded = useRef(false);
  const shown = shownCount(rows.length, expanded);
  const foldable = shownCount(rows.length, false) < rows.length;

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new MutationObserver(() => {
      if (element.querySelector("li[hidden] dialog[open]")) setExpanded(true);
    });
    observer.observe(element, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open", "hidden"],
    });
    return () => observer.disconnect();
  }, []);

  // Show fewer takes away the lines above the button, which can leave it off
  // the screen: bring it back once they are gone.
  useEffect(() => {
    if (expanded || !justFolded.current) return;
    justFolded.current = false;
    button.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  return (
    <div className="flex flex-col border-t border-border">
      <ul ref={list} id={id} aria-label={label} className="flex flex-col">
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
