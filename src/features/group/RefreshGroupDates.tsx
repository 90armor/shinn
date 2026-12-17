"use client";

import { useEffect } from "react";
import { groupsUpdatedAtAction } from "./actions";
import { deviceStorage, refreshUpdatedAt } from "./recentGroups";

/**
 * In the root layout (renders nothing): asks the server when each of this
 * device's recent groups last changed, on load and whenever the tab is shown
 * again, so changes made by others show in the groups lists' dates. A group
 * open here keeps its own date current through RememberGroup. Effect-only:
 * the logic is refreshUpdatedAt (unit-tested); E2E covers the load.
 */
export function RefreshGroupDates() {
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void refreshUpdatedAt(deviceStorage, groupsUpdatedAtAction, window);
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  return null;
}
