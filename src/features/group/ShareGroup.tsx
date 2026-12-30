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
import { CopyIcon, ShareIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { cx } from "@/lib/cx";
import { sharePhone, usePhoneShare } from "./phoneShare";

export type ShareGroupProps = {
  groupId: string;
  justCreated: boolean;
  className?: string;
  /**
   * Only with the "Group created" notice: the page, where the header's Copy
   * link button covers every other visit. Below md the notice is alone and
   * points to the top bar's share icon.
   */
  noticeOnly?: boolean;
  /**
   * Add the share icon, where the phone has a share menu. Left out in "Delete
   * group?": no reason to send a link that is about to go.
   */
  withShare?: boolean;
};

// A successful copy shows a toast; only the fallback text stays here.
type CopyStatus = "idle" | "manual";

const STATUS_TEXT: Record<CopyStatus, string> = {
  idle: "",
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
 * A compact "Share link" field (the link with a copy icon inside, and on
 * phones a share icon that opens the phone's share menu) and, right after
 * creating the group, the "save this link" notice: there is no login, so the
 * link is the only way back. The link is always `origin + /groups/<id>`,
 * never the current URL (it may carry `?created=1`).
 */
export function ShareGroup({
  groupId,
  justCreated,
  className,
  noticeOnly = false,
  withShare = false,
}: ShareGroupProps) {
  const link = useGroupLink(groupId);
  const inputId = useId();
  const [status, setStatus] = useState<CopyStatus>("idle");
  const showToast = useToast();
  const canShare = usePhoneShare() && withShare;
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
    // Clear the fallback text first; a copy that works shows a toast.
    setStatus("idle");
    if (await copyText(navigator.clipboard, link)) {
      showToast("Link copied");
      return;
    }
    const input = document.getElementById(inputId);
    if (input instanceof HTMLInputElement) input.select();
    setStatus("manual");
  }

  async function shareLink() {
    setStatus("idle");
    if ((await sharePhone(navigator, { url: link })) === "failed")
      await copyLink();
  }

  if (noticeOnly && !showNotice) return null;

  return (
    <section
      aria-label="Share this group"
      className={cx("flex flex-col gap-1.5", className)}
    >
      {showNotice && (
        <p className="rounded-md bg-field p-3 text-sm md:mb-1.5">
          <span className={cx("font-medium", noticeOnly && "max-md:hidden")}>
            Group created — save this link to come back.
          </span>
          {noticeOnly && (
            <span className="md:hidden">
              <span className="font-medium">
                Group created. Save its link to come back:
              </span>{" "}
              tap{" "}
              <span className="inline-block align-[-3px] [&>svg]:size-4">
                <ShareIcon />
              </span>
              <span className="sr-only">Share this link</span> at the top.
            </span>
          )}{" "}
          Anyone with it can view and edit this group; there is no login.
        </p>
      )}
      <div
        className={cx("flex flex-col gap-1.5", noticeOnly && "max-md:hidden")}
      >
        <label htmlFor={inputId} className="text-xs font-semibold text-muted">
          Share link
        </label>
        {/* One soft field (mockup "Share link"): the link, cut with … when
          long, and its icons inside it. */}
        <div className="flex min-h-11 items-center gap-1 rounded-md bg-field pl-3 has-[input:focus-visible]:bg-surface forced-colors:border">
          <input
            id={inputId}
            value={link}
            readOnly
            className="min-w-0 flex-1 self-stretch truncate rounded-sm bg-transparent text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onFocus={(event) => event.currentTarget.select()}
          />
          {/* No fill of its own: only the icon shows, darker on hover. */}
          <Button
            variant="quiet"
            size="icon"
            aria-label="Copy link"
            title="Copy link"
            className="shrink-0"
            onClick={copyLink}
          >
            <CopyIcon />
          </Button>
          {/* Not named "Share link": that is the field's own label. */}
          {canShare && (
            <Button
              variant="quiet"
              size="icon"
              aria-label="Share this link"
              title="Share this link"
              className="-ml-1 shrink-0"
              onClick={shareLink}
            >
              <ShareIcon />
            </Button>
          )}
        </div>
        <p role="status" aria-live="polite" className="text-sm font-medium">
          {STATUS_TEXT[status]}
        </p>
      </div>
    </section>
  );
}

// How long the copied tick stays on the Copy link button.
const COPIED_MS = 2000;

/**
 * Copying and sharing the group link from the header's icon buttons. A copy
 * shows a "Link copied" toast and `copied` for a moment; if the browser
 * refuses (no permission, no clipboard on plain http), `manual` opens
 * CopyByHand. `share` opens the phone's share menu, and copies where there is
 * none or it fails.
 */
export function useCopyLink(groupId: string) {
  const link = useGroupLink(groupId);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const showToast = useToast();
  // Bumped on every copy, so a second copy restarts the tick's timer.
  const [copies, setCopies] = useState(0);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied, copies]);

  async function copy() {
    // Cleared first, so a second copy restarts the tick.
    setCopied(false);
    if (await copyText(navigator.clipboard, link)) {
      setCopied(true);
      showToast("Link copied");
      setCopies((count) => count + 1);
      return;
    }
    setManual(true);
  }

  async function share() {
    if ((await sharePhone(navigator, { url: link })) === "failed") await copy();
  }

  return { copied, copy, share, manual, closeManual: () => setManual(false) };
}

/** The "Share link" dialog for a refused copy (useCopyLink's `manual`). */
export function CopyByHand({
  groupId,
  open,
  onClose,
}: {
  groupId: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Share link">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          Your browser did not allow copying. Select the link and copy it.
        </p>
        {open && <ShareGroup groupId={groupId} justCreated={false} />}
      </div>
    </Modal>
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
