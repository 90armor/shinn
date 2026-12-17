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

/** A chevron pointing right: opens more (an Expenses list row). */
export function ChevronRightIcon() {
  return (
    <Icon>
      <path d="M8 5l5 5-5 5" />
    </Icon>
  );
}
