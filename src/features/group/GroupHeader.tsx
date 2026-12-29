"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClassName } from "@/components/Button";
import { MoreIcon, PencilIcon, ShareIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { AboutLink } from "@/features/about/AboutLink";
import type { BalanceTransfer } from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { ShareSummary } from "@/features/share/ShareSummary";
import type { CurrencyCode } from "@/lib/currency";
import { EditGroupForm } from "./EditGroupForm";
import { CopyLinkButton, ShareGroup } from "./ShareGroup";

export type GroupHeaderProps = {
  groupId: string;
  name: string;
  /** Shown read-only in Edit group. */
  currency: CurrencyCode;
  /** The meta line: "MMK · 4 members · 188,000 spent" (groupSummaryLine). */
  summary: string;
  /** The newest expense (Share summary's "This expense"); none: no Share summary. */
  newestExpense: Expense | undefined;
  transfers: readonly BalanceTransfer[];
  justCreated: boolean;
};

/**
 * The group page header. From md up: the name with one row of buttons,
 * "⤴ Summary" (Share summary), a Copy link icon and an Edit icon (Su,
 * 2026-12-17: icons alone where they are plain, icon + text where not), then
 * the meta line. Below md (mockup D-Group): a bar with "‹ Groups" (the home
 * groups list) and "⋯", which opens a sheet with the Share link field (its
 * icons: Copy link, and the phone's share menu), Share summary, Settings and
 * the About link (no Menu on this page to hold it); the header buttons are
 * hidden then. The Share link field and its notice show on the page at every
 * width only right after creating the group (mockup C-States).
 * The bar carries data-group-phone-bar (the group id), which hides the
 * layout's phone bar (Logo + Menu) on this page (GroupsNav's
 * hidePhoneBarCss), so there is one bar.
 *
 * ShareSummary and EditGroupForm render once: on phones only their buttons
 * are hidden (a <dialog> inside display:none would not show), and the menu
 * opens their Modals through openRequest.
 */
export function GroupHeader({
  groupId,
  name,
  currency,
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
      {/* Full bleed (the viewport's width less its edges, centred on the column; no
          sidebar below md) and up against the top: undoes the page's top
          padding (py-6, sm:py-16). */}
      <div
        data-group-phone-bar={groupId}
        className="relative left-1/2 -mt-6 flex w-[calc(100vw-var(--edge-left)-var(--edge-right))] -translate-x-1/2 sm:-mt-16 h-14 items-center justify-between gap-4 border-b border-border bg-paper px-2 md:hidden"
      >
        <Link href="/" className={buttonClassName({ variant: "ghost" })}>
          <span aria-hidden="true">‹</span>Groups
        </Link>
        <Button
          variant="quiet"
          size="icon"
          aria-label="Group menu"
          title="Group menu"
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
          <CopyLinkButton groupId={groupId} className="max-md:hidden" />
          <EditGroupForm
            groupId={groupId}
            name={name}
            currency={currency}
            triggerClassName="max-md:hidden"
            openRequest={settingsRequest}
          />
        </div>
      </div>
      <p className="text-sm text-muted">{summary}</p>
      <ShareGroup
        groupId={groupId}
        justCreated={justCreated}
        noticeOnly
        withShare
      />
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={name}>
        <div className="flex flex-col gap-4">
          <ShareGroup groupId={groupId} justCreated={false} withShare />
          <div className="flex flex-col gap-2">
            {newestExpense && (
              <Button
                variant="secondary"
                onClick={() => {
                  setMenuOpen(false);
                  setShareRequest((count) => count + 1);
                }}
              >
                <ShareIcon />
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
              <PencilIcon />
              Settings
            </Button>
          </div>
          {/* The Modal closes itself when its page is left. */}
          <AboutLink />
        </div>
      </Modal>
    </div>
  );
}
