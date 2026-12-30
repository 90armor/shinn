import type { ReactNode } from "react";

/**
 * Small line icons (20×20, 1.5 stroke, currentColor), drawn like the Theme
 * choice's. Decorative (aria-hidden): the button around one carries the name.
 */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** A pencil: edit. */
export function PencilIcon() {
  return (
    <Icon>
      <path d="M13.5 3.5a1.75 1.75 0 0 1 2.5 2.5L7 15l-3.5 1 1-3.5z" />
      <path d="M12 5l3 3" />
    </Icon>
  );
}

/** Two chain links: the group's link. */
export function LinkIcon() {
  return (
    <Icon>
      <path d="M8.5 11.5a3 3 0 0 0 4.24 0l2.5-2.5a3 3 0 0 0-4.24-4.24l-.75.75" />
      <path d="M11.5 8.5a3 3 0 0 0-4.24 0l-2.5 2.5a3 3 0 0 0 4.24 4.24l.75-.75" />
    </Icon>
  );
}

/** A tick: done (e.g. copied). */
export function CheckIcon() {
  return (
    <Icon>
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </Icon>
  );
}

/** Two overlapping sheets: copy. */
export function CopyIcon() {
  return (
    <Icon>
      <rect x="7" y="7" width="10" height="10" rx="1.5" />
      <path d="M13 4.5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h.5" />
    </Icon>
  );
}

/** An arrow up out of a tray: share. */
export function ShareIcon() {
  return (
    <Icon>
      <path d="M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11" />
      <path d="M13 6l-3-3-3 3" />
      <path d="M10 3v9.5" />
    </Icon>
  );
}

/** An arrow pointing right: from one to the other (who pays whom). */
export function ArrowRightIcon() {
  return (
    <Icon>
      <path d="M4 10h12" />
      <path d="M11.5 5.5L16 10l-4.5 4.5" />
    </Icon>
  );
}

/** An arrow pointing left: back to the view before. */
export function ArrowLeftIcon() {
  return (
    <Icon>
      <path d="M16 10H4" />
      <path d="M8.5 5.5L4 10l4.5 4.5" />
    </Icon>
  );
}

/** Three dots in a row: more. */
export function MoreIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 shrink-0"
      fill="currentColor"
    >
      <circle cx="4" cy="10" r="1.6" />
      <circle cx="10" cy="10" r="1.6" />
      <circle cx="16" cy="10" r="1.6" />
    </svg>
  );
}

/** A chevron pointing left: the calendar's previous month. */
export function ChevronLeftIcon() {
  return (
    <Icon>
      <path d="M12 5l-5 5 5 5" />
    </Icon>
  );
}

/** A chevron pointing right: opens more (an Expenses list row), the calendar's next month. */
export function ChevronRightIcon() {
  return (
    <Icon>
      <path d="M8 5l5 5-5 5" />
    </Icon>
  );
}

/** A circled "i": a note that explains (the home page's groups note). */
export function InfoIcon() {
  return (
    <Icon>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 9v5M10 6.5v.01" />
    </Icon>
  );
}

/** Two people: a group and its members. */
export function UsersIcon() {
  return (
    <Icon>
      <circle cx="7.5" cy="7" r="2.75" />
      <circle cx="14" cy="8" r="2.25" />
      <path d="M2.5 16c.8-2.9 2.6-4.4 5-4.4s4.2 1.5 5 4.4" />
      <path d="M12.5 12.2c2.4-.4 4.1.9 5 3.6" />
    </Icon>
  );
}

/** A receipt card: an expense. */
export function ReceiptIcon() {
  return (
    <Icon>
      <rect x="3" y="4" width="14" height="12" rx="2" />
      <path d="M3 8h14M6.5 12h3.5" />
    </Icon>
  );
}

/** An arrow to a bar: settle up. */
export function SettleIcon() {
  return (
    <Icon>
      <path d="M3.5 10h9M9.5 6.5l3.5 3.5-3.5 3.5M16 4.5v11" />
    </Icon>
  );
}

/** A padlock: no login needed. */
export function LockIcon() {
  return (
    <Icon>
      <rect x="4" y="9" width="12" height="8" rx="2" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
    </Icon>
  );
}

/** A coin: money, currencies. */
export function CoinIcon() {
  return (
    <Icon>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6.5v7M12 8.25h-2.6a1.25 1.25 0 0 0 0 2.5h1.2a1.25 1.25 0 0 1 0 2.5H8" />
    </Icon>
  );
}

/** Three lines: opens the Menu drawer (phone bar). */
export function MenuIcon() {
  return (
    <Icon>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
    </Icon>
  );
}

/** A tick in a circle: it worked (a toast). */
export function CheckCircleIcon() {
  return (
    <Icon>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M6.8 10.3l2.2 2.2 4.2-4.7" />
    </Icon>
  );
}

/** A cross in a circle: it did not work (a toast). */
export function CrossCircleIcon() {
  return (
    <Icon>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M7.5 7.5l5 5M12.5 7.5l-5 5" />
    </Icon>
  );
}

/** A cross: closes a dialog, sheet or drawer. */
export function CloseIcon() {
  return (
    <Icon>
      <path d="M5 5l10 10M15 5L5 15" />
    </Icon>
  );
}

/** A plus: add (an expense, a member, a group). */
export function PlusIcon() {
  return (
    <Icon>
      <path d="M10 4.5v11M4.5 10h11" />
    </Icon>
  );
}

/** Two turning arrows: repeat an expense. */
export function RepeatIcon() {
  return (
    <Icon>
      <path d="M4 9.5A6 6 0 0 1 14.6 6M15 3v3.5h-3.5M16 10.5A6 6 0 0 1 5.4 14M5 17v-3.5h3.5" />
    </Icon>
  );
}

/** A bin: delete or remove (opens a confirmation). */
export function TrashIcon() {
  return (
    <Icon>
      <path d="M4 6h12M8 6V4.5h4V6M6 6l.7 9.6a1.5 1.5 0 0 0 1.5 1.4h3.6a1.5 1.5 0 0 0 1.5-1.4L14 6" />
    </Icon>
  );
}

/** An arrow turning back: undo a payment. */
export function UndoIcon() {
  return (
    <Icon>
      <path d="M7.5 5L4 8.5 7.5 12M4 8.5h8a4 4 0 0 1 0 8H9" />
    </Icon>
  );
}

/** A till receipt: the Expenses tab. */
export function BillIcon() {
  return (
    <Icon>
      <path d="M5 2.5h10v15l-2.5-1.7-2.5 1.7-2.5-1.7L5 17.5z" />
      <path d="M7.8 6.8h4.4M7.8 10.2h4.4" />
    </Icon>
  );
}

/** Two arrows, there and back: payments. */
export function PaymentsIcon() {
  return (
    <Icon>
      <path d="M4 7h11.5M12.5 4l3 3-3 3M16 13H4.5M7.5 10l-3 3 3 3" />
    </Icon>
  );
}

/** A clock: what happened when. */
export function ClockIcon() {
  return (
    <Icon>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4l2.5 1.5" />
    </Icon>
  );
}
