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
import { ChevronLeftIcon, ChevronRightIcon } from "./Icons";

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
          // Half a phone's sheet is narrow: room for a whole "28 May 2026".
          rightOfPair && "max-[411px]:gap-1 max-[411px]:px-1.5",
          error && "inset-ring-2 inset-ring-danger",
        )}
      >
        <span
          id={valueId}
          className={cx("min-w-0 truncate", !value && "text-muted")}
        >
          {value ? formatCalendarDate(value) : "Choose a date"}
        </span>
        {/* Right of a pair on a phone under 372px, the date needs the room. */}
        <CalendarIcon narrowHidden={rightOfPair} />
      </button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          onKeyDown={onPanelKeyDown}
          className={cx(
            // A popover look, though inline: rounder, with the segment lift.
            "flex flex-col gap-1 rounded-2xl border border-border bg-surface p-2 shadow-segment",
            // Phone: 7 days of 44px don't fit inside a Modal's padding, so the
            // calendar reaches into it (--modal-padding), up to 8px from the
            // sheet's edge: still a card, with room for the days' focus rings
            // (the sheet's scrolling body, which carries the padding, clips
            // its overflow). Outside a Modal the reach is 0.
            "[--reach:calc(var(--modal-padding,0.5rem)-0.5rem)] max-sm:mx-[calc(var(--reach)*-1)] max-sm:px-0",
            // Right of a pair: reach back over the left column and the 0.75rem
            // gap (percentages are of this column), plus the reach on a
            // phone; relative so it paints over the left field's messages.
            rightOfPair &&
              "relative z-10 ml-[calc(-100%-0.75rem)] w-[calc(200%+0.75rem)] max-sm:mr-0 max-sm:ml-[calc(-100%-0.75rem-var(--reach))] max-sm:w-[calc(200%+0.75rem+2*var(--reach))]",
          )}
        >
          {/* The month on the left; Today and the month arrows together on
              the right (no footer row). */}
          <div className="flex items-center gap-1 pl-2 max-sm:px-1">
            <h3
              id={headingId}
              aria-live="polite"
              className="min-w-0 flex-1 text-base font-semibold"
            >
              {formatMonthYear(shownMonth)}
            </h3>
            <Button
              variant="ghost"
              disabled={!todayPickable}
              onClick={() => pick(today)}
            >
              Today
            </Button>
            <Button
              variant="quiet"
              size="icon"
              aria-label="Previous month"
              disabled={!canGoBack}
              onClick={() => stepMonth(-1)}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              variant="quiet"
              size="icon"
              aria-label="Next month"
              disabled={!canGoForward}
              onClick={() => stepMonth(1)}
            >
              <ChevronRightIcon />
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
                    className="h-7 text-xs font-medium tracking-wide text-muted uppercase"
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
                          // The 44px cell is the target; the circle inside is
                          // the look (and carries the focus ring).
                          className="group flex min-h-11 w-full items-center justify-center outline-none disabled:cursor-not-allowed"
                        >
                          <DayCircle
                            day={Number(day.slice(8))}
                            selected={day === value}
                            today={day === today}
                            disabled={!selectable(day)}
                          />
                        </button>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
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

/**
 * A day's 40px circle: primary when chosen; today (not chosen) primary text with a
 * dot under it; days that can't be picked faded, with no hover.
 */
export function DayCircle({
  day,
  selected,
  today,
  disabled,
}: {
  day: number;
  selected: boolean;
  today: boolean;
  disabled: boolean;
}) {
  return (
    <span
      className={cx(
        "relative flex size-10 items-center justify-center rounded-full text-sm tabular-nums transition-colors",
        "group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-focus",
        selected
          ? "bg-primary font-semibold text-on-primary forced-colors:outline-2"
          : disabled
            ? "text-muted opacity-50"
            : "text-ink group-hover:bg-field",
        today &&
          !selected &&
          // Forced colors drop the fill and the dot: an edge marks today.
          "font-semibold text-primary after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-primary forced-colors:border",
      )}
    >
      {day}
    </span>
  );
}

function CalendarIcon({ narrowHidden }: { narrowHidden: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={cx(
        "size-5 shrink-0 text-muted",
        narrowHidden && "max-[371px]:hidden",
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
