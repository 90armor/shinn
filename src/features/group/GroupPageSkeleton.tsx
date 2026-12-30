import { Skeleton } from "@/components/Skeleton";

/** Two who-pays-whom lines, then two Expenses rows: enough to hold the page. */
const LINES = ["w-40", "w-32"] as const;
const ROWS = [
  ["w-36", "w-44"],
  ["w-28", "w-40"],
] as const;

/**
 * The group page while it loads (its Suspense fallback): grey blocks in the
 * page's shapes (name and summary line, header buttons, the You owe and
 * who-pays-whom cards, the tab bar, two list rows), the same column and gaps as the page,
 * so nothing jumps when the group arrives. Screen readers hear "Loading
 * group…" instead.
 */
export function GroupPageSkeleton() {
  return (
    <div className="flex w-full max-w-2xl flex-col gap-7">
      <p role="status" className="sr-only">
        Loading group…
      </p>
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <Skeleton className="h-8 w-48 max-w-[60%] max-md:h-10" />
          <div className="flex gap-2 max-md:hidden">
            <Skeleton round className="h-11 w-28" />
            <Skeleton round className="h-11 w-11" />
            <Skeleton round className="h-11 w-11" />
          </div>
        </div>
        <Skeleton className="h-4 w-64 max-w-[80%]" />
      </div>
      <div className="flex flex-col gap-4">
        {/* YouCard's height once it is answered. */}
        <div className="flex min-h-18 items-center gap-3 rounded-card bg-surface px-4 shadow-card sm:px-6 forced-colors:border">
          <Skeleton round className="size-8" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-card bg-surface p-4 shadow-card sm:p-6 forced-colors:border">
          <Skeleton className="h-6 w-40" />
          <div className="flex flex-col border-t border-border">
            {LINES.map((width) => (
              <div
                key={width}
                className="flex min-h-14 items-center gap-2 border-b border-border py-2 last:border-b-0 sm:gap-3"
              >
                <Skeleton round className="size-8" />
                <Skeleton round className="size-8" />
                <Skeleton className={`h-4 ${width} max-w-[40%]`} />
                <div className="flex-1" />
                <Skeleton className="h-4 w-20 max-sm:hidden" />
                <Skeleton round className="h-11 w-16 sm:w-28" />
              </div>
            ))}
          </div>
          {/* Below md the real ones are not in the card. */}
          <div className="flex justify-end gap-2 max-md:hidden">
            <Skeleton round className="h-11 w-28" />
            <Skeleton round className="h-11 w-36" />
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-28 md:h-11 md:w-96" />
        <div className="flex flex-col gap-4">
          {ROWS.map(([title, line]) => (
            <div
              key={title}
              className="flex items-center justify-between gap-4"
            >
              <div className="flex flex-col gap-2">
                <Skeleton className={`h-4 ${title}`} />
                <Skeleton className={`h-3 ${line}`} />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
