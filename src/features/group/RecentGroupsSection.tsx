"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import {
  deviceStorage,
  parseRecentGroups,
  readRecentGroupsRaw,
  type RecentGroup,
} from "./recentGroups";

/** Another tab changed the list. */
function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * "Recent groups on this device" on the home page. The stored string is the
 * snapshot (stable while unchanged); the server snapshot is null, so the
 * server and hydration renders are empty and the list appears after.
 */
export function RecentGroupsSection() {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRecentGroupsRaw(deviceStorage),
    () => null,
  );
  const groups = useMemo(() => parseRecentGroups(raw), [raw]);
  return <RecentGroupsList groups={groups} />;
}

export function RecentGroupsList({
  groups,
}: {
  groups: readonly RecentGroup[];
}) {
  if (groups.length === 0) return null;
  return (
    <section
      aria-labelledby="recent-groups-heading"
      className="flex w-full flex-col gap-2 text-left"
    >
      <h2 id="recent-groups-heading" className="text-lg font-semibold">
        Recent groups on this device
      </h2>
      <ul className="flex flex-col divide-y divide-border">
        {groups.map((group) => (
          <li key={group.id}>
            <Link
              href={`/groups/${group.id}`}
              className="flex min-h-11 items-center rounded-md font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {/* Own element: bare text in a flex box can't shrink below its longest word. */}
              <span className="min-w-0 break-words">{group.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
