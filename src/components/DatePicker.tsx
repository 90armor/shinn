"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  addMonths,
  clampDate,
  formatLongDate,
  formatMonthYear,
  isPickable,
  monthGrid,
  monthStart,
  moveFocus,
} from "@/lib/calendar";
import { cx } from "@/lib/cx";
import { formatCalendarDate, toLocalIsoDate } from "@/lib/time";
import { Button } from "./Button";

export type DatePickerProps = {
  label: string;
  /** The form field: a hidden input posts the date as "YYYY-MM-DD", or "". */
  name: string;
  /**
   * Like an input's defaultValue: shown until the user picks a day, and again
   * after the form resets (React resets a form after its action).
   */
  defaultValue: string;
  /** Earliest and latest day that can be picked ("YYYY-MM-DD"); a UX aid, the server still checks. */
  min?: string;
  max?: string;
  /** The user's today, marked in the calendar and picked by "Today". */
  today?: string;
  hint?: string;
  error?: string;
  /**
   * The field is the right half of a two-column row (`grid-cols-2 gap-3`,
   * e.g. Amount | Date): the calendar, still inline, spans the whole row,
   * so its 7 days keep their width. It sits above the left field's
   * hint or error while open.
   */
  rightOfPair?: boolean;
};

const WEEKDAYS = [
  ["Su", "Sunday"],
  ["Mo", "Monday"],
  ["Tu", "Tuesday"],
  ["We", "Wednesday"],
  ["Th", "Thursday"],
  ["Fr", "Friday"],
  ["Sa", "Saturday"],
] as const;

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A date field with its own calendar, instead of the browser's date input
 * (hard to use in Chrome on a Mac). The field is a button showing the date;
 * it opens a calendar inline below it (no popover, so it works inside a
 * Modal's <dialog>). The calendar is a WAI-ARIA date grid: arrows move a day
 * or a week, Home/End to the week's start/end, PageUp/PageDown a month (with
 * Shift a year), Enter/Space picks, Esc closes the calendar only.
 */
export function DatePicker({
  label,
  name,
  defaultValue,
  min,
  max,
  today = "",
  hint,
  error,
  rightOfPair = false,
}: DatePickerProps) {
  const id = useId();
  const triggerId = `${id}-button`;
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;
  const panelId = `${id}-calendar`;
  const headingId = `${id}-heading`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  // null: not picked since the last reset, so defaultValue shows.
  const [picked, setPicked] = useState<string | null>(null);
  const value = picked ?? defaultValue;
  const [open, setOpen] = useState(false);
  // The day that holds the grid's tab stop; its month is the one shown.
  const [focused, setFocused] = useState(defaultValue);
  // Set by keyboard and open: move DOM focus to `focused` after the render.
  const focusDayRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // A form reset (React's, after an action) goes back to defaultValue, as an
  // uncontrolled input does: the sent date after an error, today after a
  // success.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      setPicked(null);
      setOpen(false);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  useEffect(() => {
    if (!open || !focusDayRef.current) return;
    focusDayRef.current = false;
    panelRef.current
      ?.querySelector<HTMLButtonElement>(`button[data-date="${focused}"]`)
      ?.focus();
  }, [open, focused]);

  const selectable = (day: string) => isPickable(day, value, min, max);

  function openCalendar() {
    const start =
      value || clampDate(today || toLocalIsoDate(new Date()), min, max);
    setFocused(start);
    focusDayRef.current = true;
    setOpen(true);
  }

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function pick(day: string) {
    setPicked(day);
    close();
  }

  function onGridKeyDown(event: KeyboardEvent) {
    const next = moveFocus(focused, event.key, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    const target = clampDate(next, min, max);
    // At the range's edge the day doesn't change and no render runs the
    // focus effect: leave the flag off, or a later month button press would
    // pull focus into the grid.
    if (target === focused) return;
    setFocused(target);
    focusDayRef.current = true;
  }

  // A month button disables itself on the range's first or last month; a
  // disabled button loses focus (to <body>, where Esc closes the Modal), so
  // focus then moves to the shown day.
  function stepMonth(months: number) {
    const target = clampDate(addMonths(focused, months), min, max);
    setFocused(target);
    const edge = months < 0 ? min : max;
    if (edge !== undefined && monthStart(target) === monthStart(edge)) {
      focusDayRef.current = true;
    }
  }

  // Esc closes the calendar, not the Modal: the <dialog> closes on an Esc
  // keydown that is not prevented.
  function onPanelKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  // Only read while open: openCalendar always sets `focused` to a day.
  const shownMonth = open ? monthStart(focused) : "";
  const canGoBack = min === undefined || shownMonth > monthStart(min);
  const canGoForward = max === undefined || shownMonth < monthStart(max);
  const todayPickable = today !== "" && selectable(today);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        id={labelId}
        htmlFor={triggerId}
        className="text-sm font-medium text-ink"
      >
        {label}
      </label>
      <input ref={inputRef} type="hidden" name={name} value={value} />
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-labelledby={`${labelId} ${valueId}`}
        aria-describedby={describedBy}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : openCalendar())}
        onKeyDown={open ? onPanelKeyDown : undefined}
        className={cx(
          // Same borderless field as Input.
          "flex min-h-11 w-full items-center justify-between gap-2 rounded-md bg-field px-3 text-left text-base text-ink focus-visible:bg-surface forced-colors:border",
          FOCUS_RING,
          error && "inset-ring-2 inset-ring-danger",
        )}
      >
        <span
          id={valueId}
          className={cx("min-w-0 truncate", !value && "text-muted")}
        >
          {value ? formatCalendarDate(value) : "Choose a date"}
        </span>
        {/* Right of a pair on a phone under 360px, the date needs the room. */}
        <CalendarIcon narrowHidden={rightOfPair} />
      </button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          onKeyDown={onPanelKeyDown}
          className={cx(
            "flex flex-col gap-2 rounded-md border border-border bg-surface p-2 shadow-card",
            // Phone: 7 days of 44px don't fit inside a Modal's padding, so the
            // calendar spans it (--modal-padding; no margin outside a Modal,
            // the rest still applies) with no side border, keeping 4px for
            // the days' focus rings (the bottom sheet's scrolling body, which
            // carries the padding, clips its overflow).
            "max-sm:mx-[calc(var(--modal-padding,0px)*-1)] max-sm:rounded-none max-sm:border-x-0 max-sm:px-1",
            // Right of a pair: reach back over the left column and the 0.75rem
            // gap (percentages are of this column), plus the padding on a
            // phone; relative so it paints over the left field's messages.
            rightOfPair &&
              "relative z-10 ml-[calc(-100%-0.75rem)] w-[calc(200%+0.75rem)] max-sm:mr-0 max-sm:ml-[calc(-100%-0.75rem-var(--modal-padding,0px))] max-sm:w-[calc(200%+0.75rem+2*var(--modal-padding,0px))]",
          )}
        >
          <div className="flex items-center justify-between gap-2 max-sm:px-1">
            <Button
              variant="secondary"
              aria-label="Previous month"
              disabled={!canGoBack}
              onClick={() => stepMonth(-1)}
            >
              <span aria-hidden="true">‹</span>
            </Button>
            <h3
              id={headingId}
              aria-live="polite"
              className="text-sm font-semibold"
            >
              {formatMonthYear(shownMonth)}
            </h3>
            <Button
              variant="secondary"
              aria-label="Next month"
              disabled={!canGoForward}
              onClick={() => stepMonth(1)}
            >
              <span aria-hidden="true">›</span>
            </Button>
          </div>
          <table
            role="grid"
            aria-labelledby={headingId}
            onKeyDown={onGridKeyDown}
            className="w-full table-fixed border-collapse"
          >
            <thead>
              <tr>
                {WEEKDAYS.map(([short, long]) => (
                  <th
                    key={long}
                    scope="col"
                    className="pb-1 text-xs font-medium text-muted"
                  >
                    <abbr title={long} className="no-underline">
                      {short}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthGrid(shownMonth).map((week, row) => (
                <tr key={row}>
                  {week.map((day, column) => (
                    <td
                      key={day ?? `pad-${column}`}
                      aria-selected={day === null ? undefined : day === value}
                      className="p-0.5 max-sm:p-0"
                    >
                      {day !== null && (
                        <button
                          type="button"
                          data-date={day}
                          tabIndex={day === focused ? 0 : -1}
                          disabled={!selectable(day)}
                          aria-label={formatLongDate(day)}
                          aria-current={day === today ? "date" : undefined}
                          onClick={() => pick(day)}
                          className={cx(
                            "flex min-h-11 w-full items-center justify-center rounded-md text-sm tabular-nums",
                            FOCUS_RING,
                            "disabled:cursor-not-allowed disabled:opacity-40",
                            day === value
                              ? "bg-primary font-semibold text-on-primary"
                              : "text-ink not-disabled:hover:bg-field",
                            day === today &&
                              day !== value &&
                              "border border-border-strong font-semibold",
                          )}
                        >
                          {Number(day.slice(8))}
                        </button>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end max-sm:px-1">
            <Button
              variant="secondary"
              disabled={!todayPickable}
              onClick={() => pick(today)}
            >
              Today
            </Button>
          </div>
        </div>
      )}
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          Error: {error}
        </p>
      )}
    </div>
  );
}

function CalendarIcon({ narrowHidden }: { narrowHidden: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={cx(
        "size-5 shrink-0 text-muted",
        narrowHidden && "max-[359px]:hidden",
      )}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="3" y="4.5" width="14" height="12.5" rx="1.5" />
      <path d="M3 8.5h14M7 3v3M13 3v3" />
    </svg>
  );
}
