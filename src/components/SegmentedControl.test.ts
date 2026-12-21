import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  SegmentedControl,
  type SegmentedControlProps,
} from "./SegmentedControl";

// Server-render to an HTML string: runs in the node test environment, no jsdom.
function render(props: Partial<SegmentedControlProps> = {}): string {
  return renderToStaticMarkup(
    createElement(SegmentedControl, {
      label: "Currency",
      name: "currency",
      options: [
        { value: "MMK", label: "MMK" },
        { value: "USD", label: "USD" },
        { value: "KHR", label: "KHR" },
      ],
      ...props,
      // Partial<> of the uncontrolled/controlled union loses which side the
      // test picked; each call passes one side whole.
    } as SegmentedControlProps),
  );
}

function radios(html: string): string[] {
  return html.match(/<input[^>]*>/g) ?? [];
}

function attr(html: string, name: string): string | undefined {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

function classes(tag: string): string[] {
  return attr(tag, "class")?.split(/\s+/) ?? [];
}

describe("SegmentedControl", () => {
  it("is a radiogroup named by its legend", () => {
    const html = render();
    expect(html).toMatch(/^<fieldset[^>]*role="radiogroup"/);
    const legendId = html.match(/<legend id="([^"]+)"[^>]*>Currency</)?.[1];
    expect(legendId).toBeTruthy();
    expect(attr(html, "aria-labelledby")).toBe(legendId);
  });

  it("renders one native radio per option, sharing the name", () => {
    const inputs = radios(render());
    expect(inputs.map((input) => attr(input, "value"))).toEqual([
      "MMK",
      "USD",
      "KHR",
    ]);
    for (const input of inputs) {
      expect(input).toContain('type="radio"');
      expect(input).toContain('name="currency"');
    }
  });

  it("checks only the defaultValue option", () => {
    const checked = radios(render({ defaultValue: "MMK" })).filter((input) =>
      input.includes('checked=""'),
    );
    expect(checked).toHaveLength(1);
    expect(attr(checked[0], "value")).toBe("MMK");
  });

  it("checks only the controlled value, and none for null", () => {
    const onValueChange = () => {};
    const checked = radios(render({ value: "USD", onValueChange })).filter(
      (input) => input.includes('checked=""'),
    );
    expect(checked).toHaveLength(1);
    expect(attr(checked[0], "value")).toBe("USD");
    const none = radios(render({ value: null, onValueChange })).filter(
      (input) => input.includes('checked=""'),
    );
    expect(none).toEqual([]);
  });

  it("shows only the icon when given, keeping the label as name and tooltip", () => {
    const html = render({
      options: [
        { value: "a", label: "Alpha", icon: createElement("svg") },
        { value: "b", label: "Beta" },
      ],
    });
    const [alpha, beta] = html.split("</label>");
    expect(alpha).toMatch(/<label title="Alpha"/);
    expect(alpha).toContain("<svg></svg>");
    expect(alpha).toMatch(/<span class="[^"]*sr-only[^"]*">Alpha<\/span>/);
    expect(beta).not.toContain("title=");
    expect(beta).not.toContain("sr-only");
  });

  // Node can only check classes; the look is checked in the browser.
  it("marks the selected segment by fill, shadow and weight, no outline, and shows focus", () => {
    const label = render().match(/<label[^>]*>/)?.[0] ?? "";
    expect(classes(label)).toEqual(
      expect.arrayContaining([
        "has-checked:bg-segment",
        "has-checked:shadow-segment",
        "has-checked:font-semibold",
      ]),
    );
    expect(classes(label).filter((c) => c.includes("inset-ring"))).toEqual([]);
    expect(classes(radios(render())[0])).toEqual(
      expect.arrayContaining([
        "focus-visible:outline-2",
        "focus-visible:outline-focus",
      ]),
    );
  });

  it("wires hint and error to the group and marks it invalid", () => {
    const html = render({
      hint: "One currency per group.",
      error: "Unsupported currency",
    });
    const describedBy = attr(html, "aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    for (const id of describedBy) expect(html).toContain(`id="${id}"`);
    expect(html).toContain("Error: Unsupported currency");
    expect(html).toMatch(/^<fieldset[^>]*aria-invalid="true"/);
  });

  it("has no error text or aria-invalid without an error", () => {
    const html = render();
    expect(html).not.toContain("Error:");
    expect(html).not.toContain("aria-invalid");
  });

  it("compact: labels never wrap, with smaller text and padding below sm", () => {
    const plain = (render().match(/<label class="[^"]*"/g) ?? []).map(classes);
    for (const c of plain) expect(c).not.toContain("whitespace-nowrap");
    const compact = (
      render({ compact: true }).match(/<label class="[^"]*"/g) ?? []
    ).map(classes);
    expect(compact).toHaveLength(3);
    for (const c of compact) {
      expect(c).toEqual(
        expect.arrayContaining([
          "whitespace-nowrap",
          "max-sm:text-sm",
          "max-sm:px-1",
        ]),
      );
    }
    const bar = (html: string) =>
      classes(html.match(/<div class="grid [^"]*"/)![0]);
    expect(bar(render())).toContain("auto-cols-fr");
    expect(bar(render())).not.toContain("auto-cols-auto");
  });

  // Equal columns let bold "Exact amounts" spill out of its pill on desktop:
  // compact sizes columns to their words at every width, and keeps room for
  // the bold text so the words don't shift on a change.
  it("compact: columns sized to their words at every width, bold width kept", () => {
    const bar = (html: string) =>
      classes(html.match(/<div class="grid [^"]*"/)![0]);
    const compactBar = bar(render({ compact: true }));
    expect(compactBar).toContain("auto-cols-auto");
    expect(compactBar).not.toContain("auto-cols-fr");
    expect(compactBar).not.toContain("max-sm:auto-cols-auto");
    const html = render({ compact: true });
    for (const label of ["MMK", "USD", "KHR"]) {
      const span = html.match(
        new RegExp(
          `<span data-label="${label}" class="([^"]*)">${label}</span>`,
        ),
      );
      expect(span).not.toBeNull();
      expect(span![1].split(" ")).toEqual(
        expect.arrayContaining([
          "after:content-[attr(data-label)]",
          "after:font-semibold",
          "after:invisible",
          "after:h-0",
        ]),
      );
    }
    expect(render()).not.toContain("data-label");
  });
  // Theme and Currency (docs/decisions/ui.md): the bar hugs its segments.
  it("small: the bar is only as wide as its segments, 36px segments with a 44px hit area", () => {
    const html = render({ size: "small" });
    const bar = classes(html.match(/<div class="grid [^"]*"/)![0]);
    expect(bar).toEqual(expect.arrayContaining(["w-fit", "auto-cols-auto"]));
    expect(bar).not.toContain("auto-cols-fr");
    const labels = (html.match(/<label class="[^"]*"/g) ?? []).map(classes);
    expect(labels).toHaveLength(3);
    for (const c of labels) {
      expect(c).toEqual(
        expect.arrayContaining([
          "min-h-9",
          "before:absolute",
          "before:-inset-y-1",
          "px-3.5",
        ]),
      );
      expect(c).not.toContain("min-h-11");
    }
    const plain = (render().match(/<label class="[^"]*"/g) ?? []).map(classes);
    for (const c of plain) expect(c).toContain("min-h-11");
  });

  it("small: an icon segment is 44px wide; in a row the bar sits at the right end", () => {
    const icon = render({
      size: "small",
      options: [{ value: "a", label: "Alpha", icon: createElement("svg") }],
    }).match(/<label[^>]*>/)![0];
    expect(classes(icon)).toContain("w-11");
    expect(classes(icon)).not.toContain("px-3.5");
    const bar = (html: string) =>
      classes(html.match(/<div class="grid [^"]*"/)![0]);
    expect(bar(render({ size: "small", layout: "row" }))).toContain("self-end");
    expect(bar(render({ size: "small" }))).not.toContain("self-end");
  });

  it("inline: a radiogroup named by a span on the bar's line", () => {
    const html = render({ layout: "inline", hint: "Hint", error: "Bad" });
    expect(html).toMatch(/^<div role="radiogroup"/);
    expect(html).not.toContain("<fieldset");
    const labelledBy = attr(html, "aria-labelledby");
    expect(html).toMatch(
      new RegExp(
        `<div class="[^"]*justify-between[^"]*"><span id="${labelledBy}"[^>]*>Currency</span><div class="grid`,
      ),
    );
    expect(attr(html, "aria-describedby")?.split(" ")).toHaveLength(2);
    // One line even in the 240px sidebar with a wider font: no wrap, and the
    // bar never shrinks.
    const line = classes(
      html.match(/<div class="[^"]*justify-between[^"]*"/)![0],
    );
    expect(line).not.toContain("flex-wrap");
    expect(
      classes(
        render({ layout: "inline", size: "small" }).match(
          /<div class="grid [^"]*"/,
        )![0],
      ),
    ).toContain("shrink-0");
    expect(html).toMatch(/^<div[^>]*aria-invalid="true"/);
    // No fieldset to disable them: each radio is disabled itself.
    for (const input of radios(render({ layout: "inline", disabled: true })))
      expect(input).toContain('disabled=""');
  });
});
