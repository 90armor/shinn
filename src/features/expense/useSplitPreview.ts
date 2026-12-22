import { useCallback, useState, useSyncExternalStore } from "react";
import type { CurrencyCode } from "@/lib/currency";
import { readAddExpenseForm } from "./formState";
import {
  splitPreview,
  type SplitPreview,
  type SplitPreviewValues,
} from "./splitPreview";

/** Reads a form's split fields: the same object until one of them changes. */
function createFieldReader(elementId: string) {
  let last: { key: string; values: SplitPreviewValues } | null = null;
  return () => {
    const form = document.getElementById(elementId)?.closest("form");
    if (!form) return null;
    const values = readAddExpenseForm(new FormData(form));
    const key = JSON.stringify([
      values.amount,
      values.splitMode,
      values.participantIds,
      values.splitMemberIds,
      values.exactAmounts,
      values.shareCounts,
    ]);
    if (last?.key !== key) last = { key, values };
    return last.values;
  };
}

/**
 * The split preview of the form around the element with this id. The fields
 * stay uncontrolled: this reads them from the page whenever one is typed in.
 * Null on the server and until hydration.
 */
export function useSplitPreview(
  elementId: string,
  currency: CurrencyCode,
): SplitPreview | null {
  const [read] = useState(() => createFieldReader(elementId));
  const subscribe = useCallback(
    (onChange: () => void) => {
      const form = document.getElementById(elementId)?.closest("form");
      if (!form) return () => {};
      // Native events, which bubble here after amountTyping.ts rewrote the
      // field: React's onChange may skip such a key, and after a composition
      // (IME) no input event follows the rewrite.
      form.addEventListener("input", onChange);
      form.addEventListener("compositionend", onChange);
      return () => {
        form.removeEventListener("input", onChange);
        form.removeEventListener("compositionend", onChange);
      };
    },
    [elementId],
  );
  // A new function each render, so React also reads the fields once a render
  // is on the page: one can change them with no input event (a member who
  // arrives while the dialog is open).
  const values = useSyncExternalStore(
    subscribe,
    () => read(),
    () => null,
  );
  return values && splitPreview(values, currency);
}
