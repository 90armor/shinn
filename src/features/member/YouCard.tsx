"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { ChevronRightIcon, CloseIcon } from "@/components/Icons";
import { Initials } from "@/components/Initials";
import { Modal } from "@/components/Modal";
import { pillLabelClassName } from "@/components/RadioGroup";
import { useRepeatTap } from "@/components/repeatTap";
import { useToast } from "@/components/Toast";
import type {
  BalanceTransfer,
  MemberBalance,
} from "@/features/balance/balanceView";
import type { Expense } from "@/features/expense/service";
import type { Settlement } from "@/features/settlement/service";
import { focusSettleHeading } from "@/features/settlement/SettleLines";
import { cx } from "@/lib/cx";
import { formatAmount } from "@/lib/money";
import type { Me } from "./me";
import { MemberDetail } from "./MemberDetail";
import { useMe } from "./useMe";
import { shownNames, youLine } from "./youLine";

export type YouCardProps = {
  groupId: string;
  /** Every member with their net, in the members order. */
  nets: readonly MemberBalance[];
  /** For the detail: newest first, and who pays whom. */
  expenses: readonly Expense[];
  settlements: readonly Settlement[];
  transfers: readonly BalanceTransfer[];
};

const CARD = "rounded-card bg-surface shadow-card forced-colors:border";
const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Above the who-pays-whom card: "Who are you?" with the members' names, then,
 * once one is tapped, "You owe 17,250 MMK" for them. The answer is kept in
 * this device's list (useMe) and, signed in, in the account (accountSync.ts).
 */
export function YouCard({ groupId, ...props }: YouCardProps) {
  const [me, save] = useMe(groupId);
  return <YouCardView me={me} onAnswer={save} {...props} />;
}

/** YouCard with the answer as a prop, so tests can render each state. */
export function YouCardView({
  me: answer,
  onAnswer,
  nets,
  expenses,
  settlements,
  transfers,
}: Omit<YouCardProps, "groupId"> & {
  me: Me | "loading";
  onAnswer: (me: Me) => void;
}) {
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const showToast = useToast();
  // A tap swaps what is under the finger: a name for the You owe card, Show
  // all for more names, a dialog's ✕ for Hide, the card for its dialog's Not
  // you? in a short window. A double tap's second tap must do nothing here.
  const isRepeatTap = useRepeatTap();

  // A member removed since is no answer: ask again.
  const me = nets.find(({ id }) => id === answer);
  const chosenId = me?.id;
  // Another tab took the answer back while the detail was open: without this
  // the next name tapped would open it again.
  if (open && !me) setOpen(false);

  // Keyboard: the pressed button goes with its view, which would drop the
  // focus to the page's start: it goes to the You owe card, or to this name
  // (its place in the list). null: nothing was pressed here, as when another
  // tab changes the answer.
  const card = useRef<HTMLButtonElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const focusName = useRef<number | null>(null);
  useEffect(() => {
    if (focusName.current === null) return;
    const name = names.current?.querySelectorAll("button")[focusName.current];
    (card.current ?? name)?.focus({ preventScroll: true });
    focusName.current = null;
  }, [chosenId, expanded]);

  // The server can't know the answer: a blank card, as tall as "You owe".
  if (answer === "loading") return <div className={cx(CARD, "min-h-18")} />;
  if (answer === null) return null;

  if (!me) {
    const shown = nets.slice(0, shownNames(nets.length, expanded));
    return (
      <section
        aria-labelledby={headingId}
        className={cx(CARD, "flex flex-col gap-2 px-4 pt-2 pb-4 sm:px-6")}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 id={headingId} className="font-semibold">
              Who are you?
            </h2>
            <p className="text-sm text-muted">See what you owe.</p>
          </div>
          <Button
            variant="quiet"
            size="icon"
            aria-label="Hide"
            title="Hide"
            className="-mr-3 shrink-0"
            onClick={(event) => {
              if (isRepeatTap()) return;
              focusSettleHeading(event.currentTarget);
              onAnswer(null);
              showToast("Hidden. Pick your name in Members any time.");
            }}
          >
            <CloseIcon />
          </Button>
        </div>
        <div ref={names} className="flex flex-wrap gap-2">
          {shown.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className={cx(pillLabelClassName(), FOCUS_RING)}
              onClick={() => {
                if (isRepeatTap()) return;
                focusName.current = 0;
                onAnswer(id);
              }}
            >
              <span className="min-w-0 break-words">{name}</span>
            </button>
          ))}
          {shown.length < nets.length && (
            // -my-1: 44px tall in a row of 36px pills, as their hit areas are.
            <Button
              variant="ghost"
              className="-my-1"
              onClick={() => {
                focusName.current = shown.length;
                setExpanded(true);
              }}
            >
              {`Show all ${nets.length}`}
            </Button>
          )}
        </div>
      </section>
    );
  }

  const line = youLine(me.id, me.net, transfers);
  return (
    <>
      <button
        ref={card}
        type="button"
        className={cx(
          CARD,
          FOCUS_RING,
          "flex min-h-18 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-field sm:px-6",
        )}
        onClick={() => {
          if (!isRepeatTap()) setOpen(true);
        }}
      >
        <span aria-hidden="true">
          <Initials name={me.name} tone={line.tone} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lg font-semibold [overflow-wrap:anywhere]">
            <span className={line.className}>{line.words}</span>
            {line.amount && (
              <>
                {" "}
                <span className="tabular-nums">
                  {formatAmount(line.amount)}
                </span>{" "}
                <span className="text-xs font-medium text-muted">
                  {line.amount.currency}
                </span>
              </>
            )}
          </span>{" "}
          <span className="text-sm break-words text-muted">{line.detail}</span>
        </span>
        <span className="shrink-0 text-muted">
          <ChevronRightIcon />
        </span>
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${me.name} (you)`}
        pullUp
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              if (isRepeatTap()) return;
              focusName.current = 0;
              setOpen(false);
              onAnswer(undefined);
            }}
          >
            Not you?
          </Button>
        }
      >
        {open && (
          <MemberDetail
            memberId={me.id}
            net={me.net}
            expenses={expenses}
            settlements={settlements}
            transfers={transfers}
          />
        )}
      </Modal>
    </>
  );
}
