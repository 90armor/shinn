"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { FieldRow, fieldRowLabelClassName } from "@/components/FieldRow";
import { cx } from "@/lib/cx";
import { addChip } from "./memberChips";

export type MemberChipsInputProps = {
  label: string;
  /** Every chip and the text box post under this name, in order. */
  name: string;
  /** The chips on first render. */
  defaultValue?: readonly string[];
  hint?: string;
  error?: string;
};

/**
 * Names as chips, in a settings-style row: type a name and press Enter or
 * Add (shown while there is one to add) to add it, × (or Backspace in the empty box) to remove one. Each chip posts as a
 * hidden input and the text box posts too, so a name still being typed when
 * the form is sent is not lost (the server drops it if blank). The same name
 * twice (Add member's rule, memberNameKey) is refused here with a note; the
 * server checks again.
 */
export function MemberChipsInput({
  label,
  name,
  defaultValue = [],
  hint,
  error,
}: MemberChipsInputProps) {
  const id = useId();
  const inputId = `${id}-input`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const noteId = `${id}-note`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [chips, setChips] = useState<string[]>(() => [...defaultValue]);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const describedBy = [hintId, errorId, note ? noteId : undefined]
    .filter(Boolean)
    .join(" ");

  function add(): void {
    const next = addChip(chips, draft);
    setChips(next.chips);
    setDraft(next.draft);
    setNote(next.note);
  }

  function addFromButton(): void {
    add();
    // Back to the box for the next name; a phone keeps its keyboard open.
    inputRef.current?.focus();
  }

  function remove(index: number): void {
    setChips(chips.filter((_, i) => i !== index));
    setNote("");
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    // An IME (e.g. a Burmese keyboard) uses Enter to finish a word.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      // Adds a chip instead of sending the form.
      event.preventDefault();
      add();
    } else if (event.key === "Backspace" && draft === "" && chips.length > 0) {
      event.preventDefault();
      remove(chips.length - 1);
    }
  }

  return (
    <FieldRow
      label={
        <label htmlFor={inputId} className={fieldRowLabelClassName}>
          {label}
        </label>
      }
      hint={
        hint && (
          <p id={hintId} className="text-sm text-muted">
            {hint}
          </p>
        )
      }
    >
      {/* A click on the empty part of the box focuses the text box. The 12px
          row gap makes a row 44px tall (32px chip + gap), so the ×'s 44px
          tap areas on wrapped rows do not overlap. */}
      <div
        onClick={(event) => {
          if (event.target === event.currentTarget) inputRef.current?.focus();
        }}
        className={cx(
          "flex min-h-11 flex-wrap items-center gap-x-1.5 gap-y-3 rounded-md bg-field p-1.5 forced-colors:border",
          "has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus",
          error && "inset-ring-2 inset-ring-danger",
        )}
      >
        {chips.length > 0 && (
          // display: contents can drop list roles in WebKit, so they are set.
          <ul role="list" aria-label="Added names" className="contents">
            {chips.map((chip, index) => (
              <li
                role="listitem"
                key={`${index}-${chip}`}
                className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-segment pr-1 pl-3 text-sm text-ink shadow-card"
              >
                <span className="min-w-0 break-words">{chip}</span>
                <input type="hidden" name={name} value={chip} />
                <button
                  type="button"
                  aria-label={`Remove ${chip}`}
                  onClick={() => remove(index)}
                  className="relative inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted before:absolute before:-inset-2.5 before:content-[''] hover:bg-field hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    className="size-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* One flex item, as wide as the box and Add need, so nothing moves
            when Add appears. */}
        <div className="flex min-w-40 flex-1 items-center gap-1">
          <input
            ref={inputRef}
            id={inputId}
            name={name}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setNote("");
            }}
            onKeyDown={onKeyDown}
            autoComplete="off"
            enterKeyHint="enter"
            placeholder="Add a name"
            aria-describedby={describedBy || undefined}
            aria-invalid={error ? true : undefined}
            className="min-h-8 min-w-0 flex-1 bg-transparent px-1.5 text-base leading-8 text-ink placeholder:text-muted focus-visible:outline-none"
          />
          {draft.trim() !== "" && (
            // Looks 32px tall; the before: layer makes it 44px to tap.
            <button
              type="button"
              aria-label={`Add ${draft.trim()}`}
              onClick={addFromButton}
              className="relative min-h-8 min-w-11 shrink-0 rounded-full bg-primary px-3 text-sm font-medium text-on-primary before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Add
            </button>
          )}
        </div>
      </div>
      <p
        id={noteId}
        aria-live="polite"
        className={cx("text-sm text-muted", !note && "sr-only")}
      >
        {note}
      </p>
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          Error: {error}
        </p>
      )}
    </FieldRow>
  );
}
