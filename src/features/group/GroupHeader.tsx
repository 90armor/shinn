"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button, buttonClassName } from "@/components/Button";
import {
  CheckIcon,
  ChevronLeftIcon,
  LinkIcon,
  MoreIcon,
  PencilIcon,
  ShareIcon,
} from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { PhoneTopBar } from "@/components/PhoneTopBar";
import { AboutLink } from "@/features/about/AboutLink";
import type { BalanceTransfer } from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import { ShareSummary } from "@/features/share/ShareSummary";
import type { CurrencyCode } from "@/lib/currency";
import { cx } from "@/lib/cx";
import { EditGroupForm } from "./EditGroupForm";
import { useGroupScreen } from "./GroupScreens";
import { CopyByHand, ShareGroup, useCopyLink } from "./ShareGroup";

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
 * the meta line. Below md: floating glass buttons (PhoneTopBar), "‹" (named
 * "Groups", the home groups list) and one pill with the share icon (the link)
 * and "⋯", with the name between them once the heading has scrolled away. "⋯" opens a sheet with the Share link field (its
 * icons: Copy link, and the phone's share menu), Share summary, Settings and
 * the About link (no Menu on this page to hold it); the header buttons are
 * hidden then. The Share link field and its notice show on the page only right
 * after creating the group (mockup C-States), below md the notice alone.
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
  const heading = useRef<HTMLHeadingElement>(null);
  // On phones the other screens have their own heading: this one is then only
  // for screen readers, and the bar shows the name.
  const { home } = useGroupScreen();
  const groupLink = useCopyLink(groupId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareRequest, setShareRequest] = useState(0);
  const [settingsRequest, setSettingsRequest] = useState(0);

  return (
    // Below md the top padding is the floating bar's room (56px, then 16px) less
    // the page's own (py-6, sm:py-16).
    <div
      className={cx(
        "flex flex-col gap-4 max-md:pt-12 sm:max-md:pt-2",
        !home && "max-md:-mb-7",
      )}
    >
      <PhoneTopBar
        data-group-phone-bar={groupId}
        title={name}
        heading={home ? heading : undefined}
        start={
          <Link
            href="/"
            aria-label="Groups"
            title="Groups"
            className={buttonClassName({ variant: "glass", size: "icon-lg" })}
          >
            <ChevronLeftIcon />
          </Link>
        }
        end={
          <div className="flex rounded-full p-0.5 glass-float">
            <Button
              variant="in-glass"
              size="icon"
              aria-label="Share this link"
              title="Share this link"
              onClick={groupLink.share}
            >
              {groupLink.copied ? <CheckIcon /> : <ShareIcon />}
            </Button>
            <Button
              variant="in-glass"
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
        }
      />
      {/* Wraps: a long name keeps its width and the buttons go under it. */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1
          ref={heading}
          className={cx(
            "min-w-0 flex-1 basis-48 text-2xl font-semibold break-words max-md:text-3xl max-md:leading-10 max-md:font-bold",
            !home && "max-md:sr-only",
          )}
        >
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
          <Button
            variant="secondary"
            size="icon"
            aria-label="Copy link"
            title="Copy link"
            className="shrink-0 max-md:hidden"
            onClick={groupLink.copy}
          >
            {groupLink.copied ? <CheckIcon /> : <LinkIcon />}
          </Button>
          <EditGroupForm
            groupId={groupId}
            name={name}
            currency={currency}
            triggerClassName="max-md:hidden"
            openRequest={settingsRequest}
          />
        </div>
      </div>
      <p className={cx("text-sm text-muted", !home && "max-md:hidden")}>
        {summary}
      </p>
      <ShareGroup
        groupId={groupId}
        justCreated={justCreated}
        noticeOnly
        className={home ? undefined : "max-md:hidden"}
      />
      {/* Here, not in the bar: that is hidden from md up, dialog included. */}
      <CopyByHand
        groupId={groupId}
        open={groupLink.manual}
        onClose={groupLink.closeManual}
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
