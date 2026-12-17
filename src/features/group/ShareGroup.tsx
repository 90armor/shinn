"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";

export type ShareGroupProps = { groupId: string; justCreated: boolean };

type CopyStatus = "idle" | "copied" | "manual";

const STATUS_TEXT: Record<CopyStatus, string> = {
  idle: "",
  copied: "Link copied",
  manual: "Select the link and copy it",
};

// The origin never changes while the page is open: nothing to subscribe to.
const subscribeNever = () => () => {};

/**
 * The group link: always `origin + /groups/<id>`. The server renders the path
 * only (snapshot ""), the browser the full URL.
 */
export function useGroupLink(groupId: string): string {
  const origin = useSyncExternalStore(
    subscribeNever,
    () => window.location.origin,
    () => "",
  );
  return `${origin}/groups/${groupId}`;
}

/**
 * The group link, a Copy link button and the "save this link" notice: there
 * is no login, so the link is the only way back. The link is always
 * `origin + /groups/<id>`, never the current URL (it may carry `?created=1`).
 */
export function ShareGroup({ groupId, justCreated }: ShareGroupProps) {
  const link = useGroupLink(groupId);
  const inputId = useId();
  const [status, setStatus] = useState<CopyStatus>("idle");
  // With cacheComponents, Next keeps a page left by an in-app link (the
  // sidebar) mounted but hidden in <Activity>, and Back shows it again with
  // its props, justCreated included (cacheComponents.md › Navigation with
  // Activity). Hiding runs this cleanup, so the notice goes then
  // (preserving-ui-state.md › Resetting stale status messages). Strict Mode
  // in dev also runs cleanup + setup once on mount, synchronously: the setup
  // cancels the queued hide before the microtask runs.
  const [hidden, setHidden] = useState(false);
  const leaving = useRef(false);
  useLayoutEffect(() => {
    leaving.current = false;
    return () => {
      leaving.current = true;
      queueMicrotask(() => {
        if (leaving.current) setHidden(true);
      });
    };
  }, []);
  const showNotice = justCreated && !hidden;

  // Drop ?created=1 from the address bar once the page is up, so a bookmark
  // or an address-bar copy is the plain group link. The notice stays until
  // the next render (e.g. refresh() after an action). Next.js syncs its
  // router with the native History API (linking-and-navigating.md ›
  // window.history.replaceState).
  useEffect(() => {
    if (justCreated)
      window.history.replaceState(null, "", `/groups/${groupId}`);
  }, [justCreated, groupId]);

  async function copyLink() {
    // Clear first (rendered while the copy is awaited), so every click changes
    // the live region and a second "Link copied" is announced again.
    setStatus("idle");
    if (await copyText(navigator.clipboard, link)) {
      setStatus("copied");
      return;
    }
    // Input takes no ref, so the field is found by its id.
    const input = document.getElementById(inputId);
    if (input instanceof HTMLInputElement) input.select();
    setStatus("manual");
  }

  return (
    <section aria-label="Share this group" className="flex flex-col gap-3">
      {showNotice && (
        <p className="rounded-md border border-border bg-paper p-3 font-medium">
          Group created — save this link to come back.
        </p>
      )}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            id={inputId}
            label="Group link"
            value={link}
            readOnly
            className="w-full"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
        <Button variant="secondary" onClick={copyLink}>
          Copy link
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-sm font-medium">
        {STATUS_TEXT[status]}
      </p>
      <p className="text-sm text-muted">
        Anyone with this link can view and edit this group. There is no login,
        so save the link.
      </p>
    </section>
  );
}

/**
 * Copies `text`; false when the browser refuses (no permission) or has no
 * clipboard (`navigator.clipboard` is missing outside a secure context, e.g.
 * plain http on a LAN address).
 */
export async function copyText(
  clipboard: Pick<Clipboard, "writeText"> | undefined,
  text: string,
): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
