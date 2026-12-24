import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { UndoPaymentForm } from "./UndoPaymentForm";

// The page's size: there is one per payment, so it is empty until opened
// (docs/decisions/forms-and-pages.md › List dialogs are empty until opened).
it("a payment's closed Undo dialog is empty", () => {
  const html = renderToStaticMarkup(
    createElement(UndoPaymentForm, {
      groupId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b",
      settlementId: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
      line: "Bo Bo paid Aung 30.00 USD",
    }),
  );
  expect(html.match(/<dialog/g)).toHaveLength(1);
  expect(html).toMatch(/<dialog[^>]*><\/dialog>/);
});
