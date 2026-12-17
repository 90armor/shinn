"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import {
  byLastUpdated,
  deviceStorage,
  parseRecentGroups,
  readRecentGroupsRaw,
  subscribeRecentGroups,
  type RecentGroup,
} from "./recentGroups";
import { UpdatedDay } from "./UpdatedDay";

/** The list changed in another tab or this one; module-level, so the reference is stable. */
const subscribe = (onChange: () => void) =>
  subscribeRecentGroups(window, onChange);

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
  const groups = useMemo(() => byLastUpdated(parseRecentGroups(raw)), [raw]);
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
              className="group flex min-h-11 items-center justify-between gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {/* Own element: bare text in a flex box can't shrink below its
                  longest word. The underline is on the name only, not the date. */}
              <span className="min-w-0 font-medium break-words text-primary underline-offset-4 group-hover:underline">
                {group.name}
              </span>
              <UpdatedDay updatedAt={group.updatedAt} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
