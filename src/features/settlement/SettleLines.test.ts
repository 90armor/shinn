import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettleHeading, SettleLines } from "./SettleLines";

// The pause and where the focus goes are browser behaviour
// (e2e/markPaid.spec.ts).
// Children go as an argument (react/no-children-prop), which the type of
// SettleLines, with its required children, does not know.
const Provider = SettleLines as FunctionComponent<{ linesKey: string }>;

it("its heading can take the focus of a line that goes", () => {
  const html = renderToStaticMarkup(
    createElement(
      Provider,
      { linesKey: "a" },
      createElement(SettleHeading, null, "1 payment"),
    ),
  );
  expect(html).toMatch(/^<h2 [^>]*tabindex="-1"[^>]*>1 payment<\/h2>$/);
});
