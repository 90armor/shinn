"use client";

import { useSyncExternalStore } from "react";
import { formatUpdatedAt } from "./recentGroups";

const noSubscribe = () => () => {};

/**
 * "You can restore it until Tue 29 Dec." (on the last day the time, "until
 * 2:05 PM"), in the browser's time zone. The server does not know that zone,
 * so its render, and hydration, leave the day out.
 */
export function RestoreUntil({ until }: { until: string }) {
  const day = useSyncExternalStore(
    noSubscribe,
    () => formatUpdatedAt(until, new Date()),
    () => "",
  );
  return <>{restoreUntilText(day)}</>;
}

export function restoreUntilText(day: string): string {
  return day === ""
    ? "You can restore it."
    : `You can restore it until ${day}.`;
}
