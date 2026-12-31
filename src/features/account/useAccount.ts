import { useMemo, useSyncExternalStore } from "react";
import {
  announceRecentGroupsChange,
  deviceStorage,
  subscribeRecentGroups,
} from "@/features/group/recentGroups";
import { addAccountGroupsAction, setAccountGroupMeAction } from "./actions";
import {
  parseAccountStatus,
  readAccountRaw,
  type AccountStatus,
} from "./accountStatus";
import { createAccountSync } from "./accountSync";

/** One for the page: the sync in the layout, and signing out in the account's dialog. */
export const accountSync = createAccountSync({
  getStorage: deviceStorage,
  target: () => window,
  load: async () => {
    const response = await fetch("/api/account", { cache: "no-store" });
    if (!response.ok) throw new Error(`/api/account: ${response.status}`);
    return response.json();
  },
  addGroups: addAccountGroupsAction,
  saveMe: setAccountGroupMeAction,
});

/** Module-level, so the reference is stable. */
const subscribe = (onChange: () => void) =>
  subscribeRecentGroups(window, onChange);

/**
 * Whether signing in is on, and who is signed in, as last heard; undefined
 * until known (the server render, hydration, a first visit's first moment).
 * Then a page shows what it shows where signing in is off.
 */
export function useAccount(): AccountStatus | undefined {
  const raw = useSyncExternalStore(
    subscribe,
    () => readAccountRaw(deviceStorage),
    () => null,
  );
  return useMemo(() => parseAccountStatus(raw), [raw]);
}

/** What the sign-in route put in the address (/api/auth/google/callback). */
export const signInResult = (search: string) =>
  new URLSearchParams(search).get("signin");

/** For this page load: undefined until SyncAccount has read the address. */
let arriving: boolean | undefined;
export function setArriving(now: boolean): void {
  arriving = now;
  announceRecentGroupsChange(window);
}

/** Just back from Google, and the account's groups are not here yet. */
export function useArrivingAccount(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => arriving ?? signInResult(window.location.search) === "done",
    () => false,
  );
}
