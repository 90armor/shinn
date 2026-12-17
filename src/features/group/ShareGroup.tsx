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
import { CheckIcon, CopyIcon, LinkIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { cx } from "@/lib/cx";

export type ShareGroupProps = {
  groupId: string;
  justCreated: boolean;
  className?: string;
  /**
   * Show the field only with the "Group created" notice: the page, where the
   * header's Copy link button covers every other visit.
   */
  noticeOnly?: boolean;
};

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
 * A compact "Share link" field (the link with a copy icon inside) and, right
 * after creating the group, the "save this link" notice: there is no login,
 * so the link is the only way back. The link is always
 * `origin + /groups/<id>`, never the current URL (it may carry `?created=1`).
 */
export function ShareGroup({
  groupId,
  justCreated,
  className,
  noticeOnly = false,
}: ShareGroupProps) {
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
    const input = document.getElementById(inputId);
    if (input instanceof HTMLInputElement) input.select();
    setStatus("manual");
  }

  if (noticeOnly && !showNotice) return null;

  return (
    <section
      aria-label="Share this group"
      className={cx("flex flex-col gap-1.5", className)}
    >
      {showNotice && (
        <p className="mb-1.5 rounded-md bg-field p-3 text-sm">
          <span className="font-medium">
            Group created — save this link to come back.
          </span>{" "}
          Anyone with it can view and edit this group; there is no login.
        </p>
      )}
      <label htmlFor={inputId} className="text-xs font-semibold text-muted">
        Share link
      </label>
      {/* One soft field (mockup "Share link"): the link, cut with … when
          long, and the copy icon inside it. */}
      <div className="flex min-h-11 items-center gap-1 rounded-md bg-field pl-3 has-[input:focus-visible]:bg-surface forced-colors:border">
        <input
          id={inputId}
          value={link}
          readOnly
          className="min-w-0 flex-1 self-stretch truncate rounded-sm bg-transparent text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          onFocus={(event) => event.currentTarget.select()}
        />
        {/* Same fill as the field, so only the icon shows until hover. */}
        <Button
          variant="secondary"
          aria-label="Copy link"
          title="Copy link"
          className="shrink-0"
          onClick={copyLink}
        >
          <CopyIcon />
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-sm font-medium">
        {STATUS_TEXT[status]}
      </p>
    </section>
  );
}

// How long the copied tick stays on the Copy link button.
const COPIED_MS = 2000;

/**
 * The header's "Copy link" icon button (desktop; on phones the "⋯" menu has
 * the field). Copies the group link: the icon turns into a tick for a moment
 * and a hidden live region says "Link copied". If the browser refuses (no
 * permission, no clipboard on plain http), a "Share link" dialog shows the
 * field to copy by hand.
 */
export function CopyLinkButton({
  groupId,
  className,
}: {
  groupId: string;
  className?: string;
}) {
  const link = useGroupLink(groupId);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  // Bumped on every copy, so a second copy restarts the tick's timer.
  const [copies, setCopies] = useState(0);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied, copies]);

  async function copyLink() {
    // Cleared first, so a second copy changes the live region again.
    setCopied(false);
    if (await copyText(navigator.clipboard, link)) {
      setCopied(true);
      setCopies((count) => count + 1);
      return;
    }
    setManual(true);
  }

  return (
    <>
      <Button
        variant="secondary"
        aria-label="Copy link"
        title="Copy link"
        className={cx("shrink-0", className)}
        onClick={copyLink}
      >
        {copied ? <CheckIcon /> : <LinkIcon />}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
      <Modal open={manual} onClose={() => setManual(false)} title="Share link">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Your browser did not allow copying. Select the link and copy it.
          </p>
          {manual && <ShareGroup groupId={groupId} justCreated={false} />}
        </div>
      </Modal>
    </>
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
