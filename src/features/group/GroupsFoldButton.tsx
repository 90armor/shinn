import { Button } from "@/components/Button";

/**
 * "Show all N" / "Show fewer" under a groups list (Home, the sidebar and the
 * Menu); which rows show is shownGroups (recentGroups.ts). Not FoldedList: its
 * 3 rows and their styling are made for the who-pays-whom card. Nor its scroll
 * back to the button: little follows it here, so it stays on the screen.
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
  return (
    // -ml-1: the button's px-4 against the names' px-3.
    <div className={fullWidth ? "flex" : "-ml-1 flex"}>
      <Button
        variant="ghost"
        className={fullWidth ? "w-full" : undefined}
        aria-controls={listId}
        onClick={() => onExpandedChange(!expanded)}
      >
        {expanded ? "Show fewer" : `Show all ${count}`}
      </Button>
    </div>
  );
}
