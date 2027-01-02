"use client";

import { useId, useState, type ChangeEvent } from "react";
import { Button } from "@/components/Button";
import { CopyIcon, ShareIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { SegmentedControl } from "@/components/SegmentedControl";
import type { BalanceTransfer } from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { sharePhone, usePhoneShare } from "@/features/group/phoneShare";
import { copyText, useGroupLink } from "@/features/group/ShareGroup";
import { cx } from "@/lib/cx";
import {
  allExpensesSummaryText,
  expenseSummaryText,
  whoPaysWhomSummaryText,
} from "./summaryText";

export type ShareSummaryProps = {
  groupId: string;
  groupName: string;
  /** At least one, newest first: the first is "Latest". */
  expenses: readonly Expense[];
  transfers: readonly BalanceTransfer[];
  /** Classes for the header button (hidden on phones, where "⋯" opens it). */
  triggerClassName?: string;
  /** Bumped by the phone "⋯" menu: each new value opens the Modal. */
  openRequest?: number;
};

type Scope = "expense" | "all" | "balance";
// A successful copy shows a toast; only the fallback text stays here.
type CopyStatus = "idle" | "manual";

// Short, so the three stay on one line on a 320px phone.
const SCOPES = [
  { value: "expense", label: "Latest" },
  { value: "all", label: "All expenses" },
  { value: "balance", label: "Who pays" },
] as const;

const STATUS_TEXT: Record<CopyStatus, string> = {
  idle: "",
  manual: "Select the text and copy it",
};

function isScope(value: string): value is Scope {
  return SCOPES.some((scope) => scope.value === value);
}

/**
 * "Share summary" button in the group header + Modal: plain text of the
 * latest expense, of all of them or of who pays whom, shown as a chat bubble, with Copy
 * text, to paste into Viber or Messenger (mockup B-Summary), and on phones
 * Share…, which opens the phone's share menu. Nothing is
 * saved: the text is built in the browser from what the page loaded.
 */
export function ShareSummary({
  groupId,
  groupName,
  expenses,
  transfers,
  triggerClassName,
  openRequest = 0,
}: ShareSummaryProps) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("expense");
  const [status, setStatus] = useState<CopyStatus>("idle");
  const showToast = useToast();
  // Bumped on every open: the SegmentedControl (uncontrolled radios) remounts
  // on "Latest", matching the state reset below.
  const [opened, setOpened] = useState(0);
  const textId = useId();
  const link = useGroupLink(groupId);
  const canShare = usePhoneShare();

  function start() {
    setScope("expense");
    setStatus("idle");
    setOpened((count) => count + 1);
    setOpen(true);
  }

  // A request from the "⋯" menu opens it as the button does (state adjusted
  // during render, as in EditGroupForm).
  const [seenRequest, setSeenRequest] = useState(openRequest);
  if (openRequest !== seenRequest) {
    setSeenRequest(openRequest);
    start();
  }
  const group = { groupName, transfers, link };
  const text = {
    expense: () => expenseSummaryText(expenses[0], link),
    all: () => allExpensesSummaryText({ ...group, expenses }),
    balance: () => whoPaysWhomSummaryText(group),
  }[scope]();

  function pickScope(event: ChangeEvent<HTMLDivElement>) {
    const target = event.target;
    if (target instanceof HTMLInputElement && isScope(target.value)) {
      setScope(target.value);
      setStatus("idle");
    }
  }

  async function copy() {
    // Clear the fallback text first; a copy that works shows a toast.
    setStatus("idle");
    if (await copyText(navigator.clipboard, text)) {
      showToast("Summary copied");
      return;
    }
    const preview = document.getElementById(textId);
    const selection = window.getSelection();
    if (preview && selection) selection.selectAllChildren(preview);
    setStatus("manual");
  }

  async function share() {
    setStatus("idle");
    if ((await sharePhone(navigator, { text })) === "failed") await copy();
  }

  return (
    <>
      <Button
        variant="secondary"
        // "Summary" with a share icon (Su, 2026-12-17). The accessible name
        // stays "Share summary", which holds the visible word (WCAG 2.5.3).
        aria-label="Share summary"
        className={cx("shrink-0", triggerClassName)}
        onClick={start}
      >
        <ShareIcon />
        Summary
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Share summary"
        actions={
          <>
            <Button variant={canShare ? "secondary" : "primary"} onClick={copy}>
              <CopyIcon />
              Copy text
            </Button>
            {canShare && (
              <Button onClick={share}>
                <ShareIcon />
                Share…
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Send it to your group chat. Nobody else needs to open Shinn.
          </p>
          <div onChange={pickScope}>
            <SegmentedControl
              key={opened}
              label="What to share"
              name="summary-scope"
              options={SCOPES}
              compact
              defaultValue="expense"
            />
          </div>
          <div className="flex flex-col gap-1.5 rounded-lg bg-field p-4">
            <span className="text-xs text-muted">Preview in your chat</span>
            <pre
              id={textId}
              className="max-w-full self-start rounded-lg rounded-tl-sm bg-segment px-3.5 py-3 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap text-ink shadow-card"
            >
              {text}
            </pre>
          </div>
          <p role="status" aria-live="polite" className="text-sm font-medium">
            {STATUS_TEXT[status]}
          </p>
        </div>
      </Modal>
    </>
  );
}
