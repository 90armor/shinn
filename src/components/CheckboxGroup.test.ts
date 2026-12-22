import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckboxGroup, type CheckboxGroupProps } from "./CheckboxGroup";

// Server-render to an HTML string: runs in the node test environment, no jsdom.
function render(props: Partial<CheckboxGroupProps> = {}): string {
  return renderToStaticMarkup(
    createElement(CheckboxGroup, {
      label: "Shared by",
      name: "participantIds",
      options: [
        { value: "a", label: "Aung" },
        { value: "b", label: "Bo Bo" },
        { value: "c", label: "Chit" },
      ],
      ...props,
    }),
  );
}

function checkboxes(html: string): string[] {
  return html.match(/<input[^>]*>/g) ?? [];
}

function attr(html: string, name: string): string | undefined {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

describe("CheckboxGroup", () => {
  it("renders a fieldset whose legend is the label", () => {
    const html = render();
    expect(html).toMatch(/^<fieldset/);
    expect(html).toMatch(/<legend[^>]*>Shared by<\/legend>/);
  });

  it("puts aside beside the label, which still names the group", () => {
    const html = render({ aside: "45,000 MMK each" });
    const id = attr(html, "aria-labelledby");
    expect(html).toContain(`<span id="${id}"`);
    expect(html).toMatch(/>Shared by<\/span>45,000 MMK each<\/div>/);
    expect(html).not.toContain("<legend");
  });

  it("renders one checkbox per option, all sharing the name", () => {
    const inputs = checkboxes(render());
    expect(inputs).toHaveLength(3);
    for (const input of inputs) {
      expect(input).toContain('type="checkbox"');
      expect(input).toContain('name="participantIds"');
    }
    expect(inputs.map((input) => attr(input, "value"))).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("checks only the defaultValues options", () => {
    const checked = checkboxes(render({ defaultValues: ["a", "c"] })).filter(
      (input) => input.includes('checked=""'),
    );
    expect(checked.map((input) => attr(input, "value"))).toEqual(["a", "c"]);
  });

  it("checks nothing without defaultValues", () => {
    for (const input of checkboxes(render())) {
      expect(input).not.toContain("checked");
    }
  });

  it("wires the hint to the fieldset with aria-describedby", () => {
    const html = render({ hint: "Split equally." });
    const describedBy = attr(html, "aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(html).toMatch(/^<fieldset[^>]*aria-describedby=/);
    expect(html).toContain(`id="${describedBy}"`);
    expect(html).toContain("Split equally.");
  });

  it("shows the error as text and marks each checkbox invalid", () => {
    const html = render({ error: "Choose at least one person" });
    expect(html).toContain("Error: Choose at least one person");
    const errorId = html.match(/<p id="([^"]+)"[^>]*>Error:/)?.[1];
    expect(errorId).toBeTruthy();
    expect(attr(html, "aria-describedby")?.split(" ")).toContain(errorId);
    // aria-invalid belongs on the checkboxes; the group role does not support it.
    expect(html).not.toMatch(/^<fieldset[^>]*aria-invalid/);
    for (const input of checkboxes(html)) {
      expect(input).toContain('aria-invalid="true"');
    }
  });

  it("has no error text or aria-invalid without an error", () => {
    const html = render();
    expect(html).not.toContain("Error:");
    expect(html).not.toContain("aria-invalid");
  });

  // Node can only check classes; this does not prove the layout (checked in the
  // browser). A fieldset defaults to min-inline-size: min-content, so without
  // min-w-0 it grows to the longest unbreakable label.
  it("lets the fieldset shrink below its widest option (min-w-0)", () => {
    const fieldset = render().match(/^<fieldset[^>]*>/)?.[0] ?? "";
    expect(attr(fieldset, "class")?.split(/\s+/)).toContain("min-w-0");
  });

  it("disables the whole group", () => {
    expect(render({ disabled: true })).toMatch(/^<fieldset[^>]*disabled=""/);
  });

  describe('appearance="pills"', () => {
    it("draws pills over native checkboxes, with a check shown only while checked", () => {
      const html = render({ appearance: "pills", defaultValues: ["a"] });
      const labels = html.match(/<label class="[^"]*"/g) ?? [];
      expect(labels).toHaveLength(3);
      for (const label of labels) {
        expect(label).toContain("rounded-full");
        expect(label).toContain("has-checked:bg-chosen");
      }
      const boxes = checkboxes(html);
      expect(boxes.every((b) => b.includes('type="checkbox"'))).toBe(true);
      expect(boxes.every((b) => b.includes("appearance-none"))).toBe(true);
      expect(boxes.filter((b) => b.includes('checked=""'))).toHaveLength(1);
      // One decorative ✓ per pill, hidden unless its box is checked.
      expect(
        html.match(
          /<span class="hidden group-has-checked\/pill:contents"><svg aria-hidden="true"/g,
        ),
      ).toHaveLength(3);
    });

    it("keeps aria-invalid on each checkbox with an error", () => {
      const boxes = checkboxes(
        render({ appearance: "pills", error: "Choose at least one person" }),
      );
      expect(boxes.every((b) => b.includes('aria-invalid="true"'))).toBe(true);
    });

    // As RadioGroup's pills: a red legend and one message, no ring per pill.
    it("marks an error on the legend, not on each pill", () => {
      const html = render({
        appearance: "pills",
        error: "Choose at least one person",
      });
      expect(html).not.toContain("inset-ring-danger");
      expect(html).toMatch(/<legend[^>]*class="[^"]*\btext-danger\b[^"]*"/);
    });
  });
});
