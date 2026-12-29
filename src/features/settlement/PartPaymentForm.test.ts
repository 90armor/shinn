import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PartPaymentForm } from "./PartPaymentForm";
import type { PartPaymentLine } from "./partPayment";

const LINE: PartPaymentLine = {
  from: { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e", name: "Bo Bo" },
  to: { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", name: "Aung" },
  amount: { amount: 3334n, currency: "USD" },
  lastPaymentId: "",
};

// Only the first render: the open dialog is browser behaviour
// (e2e/partPayment.spec.ts).
const render = (lines: PartPaymentLine[]) =>
  renderToStaticMarkup(
    createElement(PartPaymentForm, {
      groupId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
      currency: "USD",
      lines,
    }),
  );

describe("PartPaymentForm", () => {
  it("is a button and a dialog that is empty until opened", () => {
    const html = render([LINE]);
    expect(html).toMatch(/<button[^>]*>Paid only part of it…<\/button>/);
    expect(html).toMatch(/<dialog[^>]*><\/dialog>/);
  });

  it("with nothing to pay keeps the dialog (it may be closing) but no button", () => {
    expect(render([])).toMatch(/^<dialog[^>]*><\/dialog>$/);
  });
});
