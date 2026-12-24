"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/Button";
import { cx } from "@/lib/cx";

/**
 * "Show all N" / "Show fewer" under a groups list (Home, the sidebar and the
 * Menu); which rows show is shownGroups (recentGroups.ts). Not FoldedList: its
 * 3 rows and their styling are made for the who-pays-whom card.
 */
export function GroupsFoldButton({
  listId,
  count,
  expanded,
  onExpandedChange,
  fullWidth = false,
}: {
  listId: string;
  /** How many groups there are in all. */
  count: number;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Home; else at the left edge, in line with the names. */
  fullWidth?: boolean;
}) {
  const button = useRef<HTMLDivElement>(null);
  const justFolded = useRef(false);

  // Show fewer takes away the rows above the button, which can leave it off
  // the screen: bring it back once they are gone (as in FoldedList).
  useEffect(() => {
    if (expanded || !justFolded.current) return;
    justFolded.current = false;
    button.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  return (
    // scroll-mb: clear of Home's fixed New group bar below md. -ml-1: the
    // button's px-4 against the names' px-3.
    <div
      ref={button}
      className={cx("flex scroll-mb-24", !fullWidth && "-ml-1")}
    >
      <Button
        variant="ghost"
        className={fullWidth ? "w-full" : undefined}
        aria-controls={listId}
        onClick={() => {
          justFolded.current = expanded;
          onExpandedChange(!expanded);
        }}
      >
        {expanded ? "Show fewer" : `Show all ${count}`}
      </Button>
    </div>
  );
}
