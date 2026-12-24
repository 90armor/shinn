import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModalProps } from "@/components/Modal";
import { UndoPaymentForm } from "./UndoPaymentForm";

// These tests read what a dialog holds, but node can't press the button that
// first opens it, so the Modal here is not lazy: it has its content while
// closed. That it is empty until then: closedDialog.test.ts.
vi.mock("@/components/Modal", async (importOriginal) => {
  const { Modal } = await importOriginal<typeof import("@/components/Modal")>();
  return {
    Modal: (props: ModalProps) =>
      createElement(Modal, { ...props, lazy: false }),
  };
});

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const PAYMENT_ID = "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";

// Server-render: only the first render (Modal closed) is visible here.
function render(): string {
  return renderToStaticMarkup(
    createElement(UndoPaymentForm, {
      groupId: GROUP_ID,
      settlementId: PAYMENT_ID,
      line: "Bo Bo paid Aung 30.00 USD",
    }),
  );
}

describe("UndoPaymentForm", () => {
  it("opens from a secondary Undo button named by the line", () => {
    expect(render()).toMatch(
      /<button type="button" class="[^"]*bg-button[^"]*" aria-label="Undo payment: Bo Bo paid Aung 30.00 USD">(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Undo<\/button>/,
    );
  });

  it("shows the word Undo at every width, not the icon alone (easy to miss)", () => {
    const button =
      render().match(/<button[^>]*aria-label="Undo payment:[^>]*>/)?.[0] ?? "";
    expect(button).toMatch(/\bmax-sm:px-3\b/);
    expect(render()).not.toContain("max-sm:hidden");
    // The word is on the button, so no tooltip repeats it.
    expect(button).not.toContain("title=");
  });

  it("asks to confirm and says what happens to the balance", () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*>Undo payment\?<\/h2>/);
    expect(html).toContain(
      "Bo Bo paid Aung 30.00 USD will be removed. The balance will show it as owed again.",
    );
  });

  it("posts the two ids as hidden fields from a danger submit outside the form", () => {
    const html = render();
    expect(html).toContain(
      `<input type="hidden" name="groupId" value="${GROUP_ID}"/>`,
    );
    expect(html).toContain(
      `<input type="hidden" name="settlementId" value="${PAYMENT_ID}"/>`,
    );
    const submit =
      html.match(
        /<button type="submit"[^>]*><svg(?:(?!<\/svg>).)*<\/svg>Undo payment<\/button>/,
      )?.[0] ?? "";
    expect(submit).toContain("bg-danger");
    expect(html.indexOf(submit)).toBeGreaterThan(html.indexOf("</form>"));
  });
});
