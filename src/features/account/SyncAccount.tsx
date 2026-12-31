"use client";

import { useEffect } from "react";
import { useToast } from "@/components/Toast";
import { subscribeRecentGroups } from "@/features/group/recentGroups";
import { accountSync, setArriving, signInResult } from "./useAccount";

/**
 * In the root layout (renders nothing): keeps this device's groups list and
 * the signed-in person's account the same, on load, whenever the tab is shown
 * again and as the list changes. Back from Google, it says how that went and
 * takes the word out of the address. Effect-only: the logic is accountSync.ts
 * (unit-tested); E2E covers the rest.
 */
export function SyncAccount() {
  const showToast = useToast();
  useEffect(() => {
    const signIn = signInResult(window.location.search);
    if (signIn !== null) {
      setArriving(signIn === "done");
      // After this round of effects: Next's router then knows of the change.
      queueMicrotask(() =>
        window.history.replaceState(null, "", window.location.pathname),
      );
    }
    void accountSync.check().then((outcome) => {
      if (signIn === null) return;
      setArriving(false);
      if (signIn !== "done" || outcome === "signed-out") {
        showToast("Could not sign in. Please try again.", "failed");
      } else if (outcome === "failed") {
        showToast(
          "Signed in, but your groups did not load. Reload the page.",
          "failed",
        );
      } else showToast("Signed in");
    });
    const onShown = () => {
      if (document.visibilityState === "visible") void accountSync.check();
    };
    const unsubscribe = subscribeRecentGroups(
      window,
      () => void accountSync.changed(),
    );
    document.addEventListener("visibilitychange", onShown);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onShown);
    };
  }, [showToast]);
  return null;
}
