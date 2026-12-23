"use client";

import { Button } from "@/components/Button";
import { useToast } from "@/components/Toast";

export function ToastDemo() {
  const showToast = useToast();

  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={() => showToast("Expense added")}>
        Show a toast
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          showToast("Su paid Aung 30,000 MMK", {
            label: "Undo",
            onAction: () => showToast("Payment undone"),
          })
        }
      >
        Show one with Undo
      </Button>
      <Button
        variant="secondary"
        onClick={() => showToast("Error: could not undo.", "failed")}
      >
        Show a failed one
      </Button>
    </div>
  );
}
