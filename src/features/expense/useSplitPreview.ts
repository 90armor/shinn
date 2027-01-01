import { useCallback, useState, useSyncExternalStore } from "react";
import type { CurrencyCode } from "@/lib/currency";
import { readAddExpenseForm, type AddExpenseFormValues } from "./formState";
import { splitPreview, type SplitPreview } from "./splitPreview";

/** Reads a form's fields: the same object until one of them changes. */
function createFieldReader(elementId: string) {
  let last: { key: string; values: AddExpenseFormValues } | null = null;
  return () => {
    const form = document.getElementById(elementId)?.closest("form");
    if (!form) return null;
    const values = readAddExpenseForm(new FormData(form));
    const key = JSON.stringify(values);
    if (last?.key !== key) last = { key, values };
    return last.values;
  };
}

/**
 * What is typed now in the form around the element with this id, and its split
 * preview. The fields stay uncontrolled: this reads them from the page whenever
 * one is typed in. Null on the server and until hydration.
 */
export function useSplitPreview(
  elementId: string,
  currency: CurrencyCode,
): { typed: AddExpenseFormValues | null; preview: SplitPreview | null } {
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
  const typed = useSyncExternalStore(
    subscribe,
    () => read(),
    () => null,
  );
  return { typed, preview: typed && splitPreview(typed, currency) };
}
