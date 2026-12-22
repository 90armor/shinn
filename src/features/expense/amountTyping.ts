import { groupThousands, toLatinDigits } from "@/lib/money";

/** The field just before an edit: its text and selection. */
export type TypedBefore = Readonly<{
  value: string;
  start: number;
  end: number;
}>;
/** The field after an edit: its text and caret. */
export type TypedAfter = Readonly<{ value: string; caret: number }>;

const AMOUNT_CHARACTERS = /^[\d,]*(\.\d*)?$/;
// Not money.ts's INTEGER_PART: a half-edited "00,000" (100,000 without its 1)
// must still regroup at the next key.
const WELL_GROUPED = /^(\d*|\d{1,3}(,\d{3})+)(\.\d*)?$/;

const withoutCommas = (text: string) => text.replaceAll(",", "");

/**
 * What an amount field shows after an edit: Burmese digits as 0-9, thousands
 * commas, the caret after the same character as before. `deleted`: Backspace
 * ("backward") or Delete ("forward"), else null.
 *
 * A comma the user typed or pasted in an odd place is never dropped: "12,50"
 * may be a decimal comma, and 1,250 is 100 times that. It stays, and the
 * server rejects it. Text that is not an amount is left exactly as typed.
 */
export function formatAmountTyping(
  before: TypedBefore,
  after: TypedAfter,
  deleted: "backward" | "forward" | null,
): TypedAfter {
  const value = toLatinDigits(after.value);
  if (!AMOUNT_CHARACTERS.test(value)) return after;

  const beforeWellGrouped = WELL_GROUPED.test(toLatinDigits(before.value));
  // What replaced the selection; "" for a delete (its end is before the start,
  // and a negative end would count from the back).
  const insertedEnd = value.length - (before.value.length - before.end);
  const inserted = value.slice(
    before.start,
    Math.max(before.start, insertedEnd),
  );
  if (
    value.includes(",") &&
    !(beforeWellGrouped && WELL_GROUPED.test(inserted))
  ) {
    return { value, caret: after.caret };
  }

  let digits = withoutCommas(value);
  let caret = withoutCommas(value.slice(0, after.caret)).length;
  // Backspace or Delete that took only one of our commas: it would come
  // straight back, so the digit next to it goes instead.
  if (
    deleted !== null &&
    beforeWellGrouped &&
    before.start === before.end &&
    value.length < before.value.length &&
    digits === withoutCommas(toLatinDigits(before.value))
  ) {
    if (deleted === "backward") caret -= 1;
    digits = digits.slice(0, caret) + digits.slice(caret + 1);
  }

  const dot = digits.indexOf(".");
  const whole = dot === -1 ? digits : digits.slice(0, dot);
  const grouped = groupThousands(whole) + digits.slice(whole.length);
  // The place in `grouped` with `caret` characters, commas aside, before it.
  let position = 0;
  for (let passed = 0; passed < caret; position++) {
    if (grouped[position] !== ",") passed++;
  }
  return { value: grouped, caret: position };
}

const DELETED: Readonly<Record<string, "backward" | "forward">> = {
  deleteContentBackward: "backward",
  deleteContentForward: "forward",
};

/**
 * Fields this file has rewritten. Per element, not in the ref's closure:
 * React detaches refs while a page is hidden, and the field keeps its text.
 */
const rewritten = new WeakSet<HTMLInputElement>();

/**
 * Ref for an uncontrolled amount input: formats it while it is typed in
 * (formatAmountTyping). Native listeners, because React has no event for
 * `beforeinput` on a delete. Without JavaScript the server reads the same
 * text. React's onChange may not fire for a key this rewrites: use onInput.
 */
export function amountTyping(element: HTMLInputElement | null) {
  if (element === null) return;
  const input = element;
  // null: nothing known (autofill), so the whole text counts as inserted.
  let before: TypedBefore | null = null;

  function onBeforeInput(event: InputEvent) {
    // The browser's undo history doesn't know our rewrites: an undo would
    // mix old and new digits (1,234 became 12,341,234.56).
    if (event.inputType.startsWith("history") && rewritten.has(input)) {
      event.preventDefault();
      return;
    }
    // A composition (IME) is one edit: keep the field as it was before it.
    if (event.isComposing && before !== null) return;
    before = {
      value: input.value,
      start: input.selectionStart ?? 0,
      end: input.selectionEnd ?? 0,
    };
  }

  function format(deleted: "backward" | "forward" | null) {
    const { value, selectionStart } = input;
    const next = formatAmountTyping(
      before ?? { value: "", start: 0, end: 0 },
      { value, caret: selectionStart ?? value.length },
      deleted,
    );
    before = null;
    if (next.value === value) return;
    rewritten.add(input);
    input.value = next.value;
    input.setSelectionRange(next.caret, next.caret);
  }

  function onInput(event: Event) {
    // Playwright's fill and some autofills send a plain Event.
    const { isComposing, inputType } = event as Partial<InputEvent>;
    if (!isComposing) format(DELETED[inputType ?? ""] ?? null);
  }
  function onCompositionStart() {
    before = null;
  }
  function onCompositionEnd() {
    format(null);
  }

  input.addEventListener("beforeinput", onBeforeInput);
  input.addEventListener("input", onInput);
  input.addEventListener("compositionstart", onCompositionStart);
  input.addEventListener("compositionend", onCompositionEnd);
  return () => {
    input.removeEventListener("beforeinput", onBeforeInput);
    input.removeEventListener("input", onInput);
    input.removeEventListener("compositionstart", onCompositionStart);
    input.removeEventListener("compositionend", onCompositionEnd);
  };
}
