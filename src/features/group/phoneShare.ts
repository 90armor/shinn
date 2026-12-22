import { useSyncExternalStore } from "react";

export type ShareResult = "done" | "failed";

/**
 * Opens the phone's own share menu (the Web Share API). "done" also when the
 * user closed it (AbortError) or one is still open (InvalidStateError): there
 * is nothing to tell them. "failed" on anything else, so the caller can copy
 * instead. Call it first thing in a tap's handler, before any await: the
 * browser refuses without a fresh tap. Give it a url or a text, not both: on
 * iOS the menu's Copy drops the url then (WebKit bug 203221).
 */
export async function sharePhone(
  nav: { share?: (data: ShareData) => Promise<void> },
  data: ShareData,
): Promise<ShareResult> {
  if (!nav.share) return "failed";
  try {
    await nav.share(data);
    return "done";
  } catch (error) {
    return error instanceof DOMException &&
      (error.name === "AbortError" || error.name === "InvalidStateError")
      ? "done"
      : "failed";
  }
}

// Below Tailwind's md breakpoint, where the group page has its phone layout.
const PHONE_QUERY = "(width < 48rem)";

function subscribePhone(onChange: () => void): () => void {
  const phone = window.matchMedia(PHONE_QUERY);
  phone.addEventListener("change", onChange);
  return () => phone.removeEventListener("change", onChange);
}

/**
 * Whether to show a share button: a phone-width screen in a browser that has
 * a share menu. Browsers offer it only on https and localhost, and some
 * in-app ones never do; there, copying is the only way. False on the server.
 */
export function usePhoneShare(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () =>
      typeof navigator.share === "function" &&
      window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
