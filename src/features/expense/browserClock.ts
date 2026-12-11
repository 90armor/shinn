import { useSyncExternalStore } from "react";
import { toLocalIsoDate } from "@/lib/time";

// The browser's clock and time zone, for the expense forms. The server runs
// in UTC and cannot know either, so the server render (and hydration) gets ""
// and the browser renders again with its own values. Nothing to subscribe
// to: a value read once per render is enough for a form.
const noSubscribe = () => () => {};

/**
 * Today in the browser's time zone ("YYYY-MM-DD"), the Add expense default.
 * The date input is uncontrolled and not yet edited when this changes from
 * "", so it shows the new defaultValue.
 */
export function useLocalToday(): string {
  return useSyncExternalStore(
    noSubscribe,
    () => toLocalIsoDate(new Date()),
    () => "",
  );
}

/**
 * The browser's IANA time zone ("Asia/Phnom_Penh"), posted as a hidden field
 * so the server checks the date range against the user's today.
 */
export function useBrowserTimeZone(): string {
  return useSyncExternalStore(
    noSubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "",
  );
}
