import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatePicker, type DatePickerProps } from "./DatePicker";

// Server-render to an HTML string: runs in the node test environment, no
// jsdom. Only the first render (calendar closed) is visible here; opening,
// picking, the keyboard and the form reset are browser behaviour (E2E).
function render(props: Partial<DatePickerProps> = {}): string {
  return renderToStaticMarkup(
    createElement(DatePicker, {
      label: "Date",
      name: "date",
      defaultValue: "2026-03-05",
      ...props,
    }),
  );
}

function tag(html: string, pattern: RegExp): string {
  const found = html.match(pattern)?.[0];
  if (!found) throw new Error(`No match for ${pattern} in ${html}`);
  return found;
}

function attr(html: string, name: string): string | undefined {
  return html.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

const trigger = (html: string) => tag(html, /<button[^>]*>/);

describe("DatePicker", () => {
  it("posts the date as YYYY-MM-DD in a hidden input with the field's name", () => {
    expect(render()).toContain(
      '<input type="hidden" name="date" value="2026-03-05"/>',
    );
  });

  it("shows the date on a button, named by the label and the date", () => {
    const html = render();
    const button = trigger(html);
    expect(attr(button, "type")).toBe("button");
    expect(html).toMatch(/<button[^>]*>[\s\S]*5 Mar 2026[\s\S]*<\/button>/);
    // aria-labelledby: the label, then the shown date ("Date 5 Mar 2026").
    const [labelId, valueId] = (attr(button, "aria-labelledby") ?? "").split(
      " ",
    );
    expect(html).toMatch(
      new RegExp(`<label[^>]*id="${labelId}"[^>]*>Date</label>`),
    );
    expect(html).toMatch(new RegExp(`id="${valueId}"[^>]*>5 Mar 2026<`));
  });

  it('shows "Choose a date" and posts "" with no date', () => {
    const html = render({ defaultValue: "" });
    expect(html).toMatch(/<button[^>]*>[\s\S]*Choose a date[\s\S]*<\/button>/);
    expect(html).toContain('<input type="hidden" name="date" value=""/>');
  });

  it("starts closed: the button says so and no calendar is rendered", () => {
    const html = render();
    const button = trigger(html);
    expect(attr(button, "aria-expanded")).toBe("false");
    expect(attr(button, "aria-controls")).toBeTruthy();
    expect(html).not.toContain('role="grid"');
  });

  it("has a 44px target and the focus ring, like Input", () => {
    const button = trigger(render());
    expect(attr(button, "class")).toMatch(/\bmin-h-11\b/);
    expect(attr(button, "class")).toMatch(/\bfocus-visible:outline-focus\b/);
    expect(attr(button, "class")).toMatch(/\bbg-field\b/);
  });

  it("ties the hint and the error to the button, and marks the error", () => {
    const html = render({ hint: "Up to a year ago", error: "Choose a date" });
    const button = trigger(html);
    const ids = (attr(button, "aria-describedby") ?? "").split(" ");
    expect(ids).toHaveLength(2);
    expect(html).toMatch(
      new RegExp(
        `<p id="${ids[0]}" class="text-sm text-muted">Up to a year ago</p>`,
      ),
    );
    expect(html).toMatch(
      new RegExp(`<p id="${ids[1]}"[^>]*>Error: Choose a date</p>`),
    );
    expect(attr(button, "class")).toMatch(/\binset-ring-danger\b/);
  });

  it("has no aria-describedby without a hint or an error", () => {
    expect(attr(trigger(render()), "aria-describedby")).toBeUndefined();
  });

  it("rightOfPair: hides the calendar icon under 360px; the date never wraps", () => {
    const icon = (html: string) => tag(html, /<svg[^>]*>/);
    expect(icon(render())).not.toContain("max-[359px]:hidden");
    expect(icon(render({ rightOfPair: true }))).toContain("max-[359px]:hidden");
    const value = tag(
      render({ rightOfPair: true }),
      /<span id="[^"]*-value"[^>]*>/,
    );
    expect(value).toContain("truncate");
  });
});
