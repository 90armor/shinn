import { Button } from "@/components/Button";

/**
 * "Show all N" / "Show fewer" under Home's groups list; which rows show is
 * shownGroups (recentGroups.ts). Not FoldedList: its 3 rows and their styling
 * are made for the who-pays-whom card. Nor its scroll back to the button:
 * little follows it here, so it stays on the screen.
 */
export function GroupsFoldButton({
  listId,
  count,
  expanded,
  onExpandedChange,
}: {
  listId: string;
  /** How many groups there are in all. */
  count: number;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
}) {
  return (
    <div className="flex">
      <Button
        variant="ghost"
        className="w-full"
        aria-controls={listId}
        onClick={() => onExpandedChange(!expanded)}
      >
        {expanded ? "Show fewer" : `Show all ${count}`}
      </Button>
    </div>
  );
}
