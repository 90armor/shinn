"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { FieldRow, fieldRowLabelClassName } from "@/components/FieldRow";
import { memberNameKey } from "@/features/member/nameKey";
import { cx } from "@/lib/cx";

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
 * Names as chips, in a settings-style row: type a name and press Enter to add
 * it, × (or Backspace in the empty box) to remove one. Each chip posts as a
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
    const value = draft.trim();
    if (value === "") return;
    const key = memberNameKey(value);
    if (chips.some((chip) => memberNameKey(chip) === key)) {
      setNote(`“${value}” is already added`);
      return;
    }
    setChips([...chips, value]);
    setDraft("");
    setNote("");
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
      {/* A click on the empty part of the box focuses the text box. */}
      <div
        onClick={(event) => {
          if (event.target === event.currentTarget) inputRef.current?.focus();
        }}
        className={cx(
          "flex min-h-11 flex-wrap items-center gap-1.5 rounded-md bg-field p-1.5 forced-colors:border",
          "has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus",
          error && "inset-ring-2 inset-ring-danger",
        )}
      >
        {chips.length > 0 && (
          <ul aria-label="Added names" className="contents">
            {chips.map((chip, index) => (
              <li
                key={`${index}-${chip}`}
                className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-surface pr-1 pl-3 text-sm text-ink shadow-card"
              >
                <span className="min-w-0 break-words">{chip}</span>
                <input type="hidden" name={name} value={chip} />
                <button
                  type="button"
                  aria-label={`Remove ${chip}`}
                  onClick={() => remove(index)}
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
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
          className="min-h-8 min-w-24 flex-1 bg-transparent px-1.5 text-base text-ink placeholder:text-muted focus-visible:outline-none"
        />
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
