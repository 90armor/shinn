import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Input } from "./Input";
import { SegmentedControl } from "./SegmentedControl";

function attr(html: string, name: string): string | undefined {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

describe('Input layout="row"', () => {
  const html = renderToStaticMarkup(
    createElement(Input, {
      layout: "row",
      label: "Group name",
      name: "name",
      hint: "Up to 60 characters",
      error: "Name is required",
    }),
  );

  it("keeps the label, hint and error wired to the field", () => {
    const inputId = attr(html.match(/<input[^>]*>/)?.[0] ?? "", "id");
    expect(html).toContain(`<label for="${inputId}"`);
    const describedBy = attr(html, "aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    for (const id of describedBy) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('aria-invalid="true"');
  });

  // FieldRow itself is layout only; it is checked here through Input.
  it("puts label + hint in the left column, field + error in the right", () => {
    const columns = html.match(
      /^<div class="[^"]*flex-wrap[^"]*"><div[^>]*>(.*?)<\/div><div[^>]*>(.*)<\/div><\/div>$/,
    );
    expect(columns?.[1]).toMatch(
      /^<label[^>]*>Group name<\/label><p[^>]*>Up to 60 characters<\/p>$/,
    );
    expect(columns?.[2]).toMatch(
      /^<input[^>]*\/><p[^>]*>Error: Name is required<\/p>$/,
    );
  });

  it("shows the hint before the field and the error after it", () => {
    const hint = html.indexOf("Up to 60 characters");
    const input = html.indexOf("<input");
    const error = html.indexOf("Error: Name is required");
    expect(hint).toBeLessThan(input);
    expect(input).toBeLessThan(error);
  });
});

describe('SegmentedControl layout="row"', () => {
  const render = (disabled = false) =>
    renderToStaticMarkup(
      createElement(SegmentedControl, {
        layout: "row",
        label: "Currency",
        name: "currency",
        options: [
          { value: "MMK", label: "MMK" },
          { value: "USD", label: "USD" },
        ],
        defaultValue: "MMK",
        hint: "Can't change later",
        disabled,
      }),
    );

  it("is a div radiogroup named by a span (no fieldset)", () => {
    const html = render();
    expect(html).not.toContain("<fieldset");
    expect(html).toMatch(/^<div role="radiogroup"/);
    const labelId = html.match(/<span id="([^"]+)"[^>]*>Currency</)?.[1];
    expect(labelId).toBeTruthy();
    expect(attr(html, "aria-labelledby")).toBe(labelId);
  });

  it("disables each radio itself when disabled", () => {
    const radios = render(true).match(/<input[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    for (const radio of radios) expect(radio).toContain('disabled=""');
  });
});
