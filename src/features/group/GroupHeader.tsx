"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClassName } from "@/components/Button";
import { Modal } from "@/components/Modal";
import type { BalanceTransfer } from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { ShareSummary } from "@/features/share/ShareSummary";
import { EditGroupForm } from "./EditGroupForm";
import { ShareGroup } from "./ShareGroup";

export type GroupHeaderProps = {
  groupId: string;
  name: string;
  /** The meta line: "MMK · 4 members · 188,000 spent" (groupSummaryLine). */
  summary: string;
  /** The newest expense (Share summary's "This expense"); none: no Share summary. */
  newestExpense: Expense | undefined;
  transfers: readonly BalanceTransfer[];
  justCreated: boolean;
};

/**
 * The group page header. From md up: the name with Share summary and Edit,
 * the meta line and the compact Share link field (mockup B-Group). Below md
 * (mockup D-Group): a bar with "‹ Groups" (the home groups list) and "⋯",
 * which opens a sheet with the Share link field (its copy icon is Copy link),
 * Share summary and Settings; the header buttons and the field are hidden
 * then, except the field with its notice right after creating the group.
 * The bar carries data-group-phone-bar, which hides the layout's phone bar
 * (Logo + Menu) on this page, so there is one bar.
 *
 * ShareSummary and EditGroupForm render once: on phones only their buttons
 * are hidden (a <dialog> inside display:none would not show), and the menu
 * opens their Modals through openRequest.
 */
export function GroupHeader({
  groupId,
  name,
  summary,
  newestExpense,
  transfers,
  justCreated,
}: GroupHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareRequest, setShareRequest] = useState(0);
  const [settingsRequest, setSettingsRequest] = useState(0);

  return (
    <div className="flex flex-col gap-4">
      {/* Full width: undoes the page's phone padding (px-4, pt-6). */}
      <div
        data-group-phone-bar
        className="-mx-4 -mt-6 flex h-14 items-center justify-between gap-4 border-b border-border bg-paper px-2 md:hidden"
      >
        <Link href="/" className={buttonClassName({ variant: "ghost" })}>
          <span aria-hidden="true">‹</span>Groups
        </Link>
        <Button
          variant="ghost"
          aria-label="Group menu"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          <MoreIcon />
        </Button>
      </div>
      {/* Wraps: a long name keeps its width and the buttons go under it. */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 flex-1 basis-48 text-2xl font-semibold break-words">
          {name}
        </h1>
        <div className="flex shrink-0 gap-2">
          {newestExpense && (
            <ShareSummary
              groupId={groupId}
              groupName={name}
              expense={newestExpense}
              transfers={transfers}
              triggerClassName="max-md:hidden"
              openRequest={shareRequest}
            />
          )}
          <EditGroupForm
            groupId={groupId}
            name={name}
            triggerClassName="max-md:hidden"
            openRequest={settingsRequest}
          />
        </div>
      </div>
      <p className="text-sm text-muted">{summary}</p>
      <ShareGroup
        groupId={groupId}
        justCreated={justCreated}
        className={justCreated ? undefined : "max-md:hidden"}
      />
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={name}>
        <div className="flex flex-col gap-4">
          <ShareGroup groupId={groupId} justCreated={false} />
          <div className="flex flex-col gap-2">
            {newestExpense && (
              <Button
                variant="secondary"
                onClick={() => {
                  setMenuOpen(false);
                  setShareRequest((count) => count + 1);
                }}
              >
                Share summary
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setMenuOpen(false);
                setSettingsRequest((count) => count + 1);
              }}
            >
              Settings
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** Three dots in a row: "more". */
function MoreIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5"
      fill="currentColor"
    >
      <circle cx="4" cy="10" r="1.6" />
      <circle cx="10" cy="10" r="1.6" />
      <circle cx="16" cy="10" r="1.6" />
    </svg>
  );
}
