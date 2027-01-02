import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  MemberChipsInput,
  type MemberChipsInputProps,
} from "./MemberChipsInput";

// Server render only: typing, Enter, Backspace and × are covered in E2E.
function render(props: Partial<MemberChipsInputProps> = {}): string {
  return renderToStaticMarkup(
    createElement(MemberChipsInput, {
      label: "Who's in it?",
      name: "members",
      ...props,
    }),
  );
}

function inputs(html: string): string[] {
  return html.match(/<input[^>]*>/g) ?? [];
}

function attr(html: string, name: string): string | undefined {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

describe("MemberChipsInput", () => {
  it("posts each chip as a hidden input, then the text box, under one name", () => {
    const all = inputs(render({ defaultValue: ["Aung", "Su"] }));
    expect(all.map((input) => attr(input, "name"))).toEqual([
      "members",
      "members",
      "members",
    ]);
    expect(all.slice(0, 2).map((input) => attr(input, "value"))).toEqual([
      "Aung",
      "Su",
    ]);
    expect(all[0]).toContain('type="hidden"');
    expect(all[2]).toContain('value=""');
    expect(all[2]).toContain('placeholder="Add a name"');
  });

  it("names the text box by its label and each × by its chip", () => {
    const html = render({ defaultValue: ["Aung"] });
    const boxId = attr(inputs(html).at(-1) ?? "", "id");
    expect(html).toContain(`<label for="${boxId}"`);
    expect(html).toContain('aria-label="Remove Aung"');
  });

  // As Input: at 24px the box cut the tails of Burmese letters.
  it("gives a name being typed a line as tall as its box", () => {
    const classes = attr(inputs(render()).at(-1) ?? "", "class")?.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["min-h-8", "leading-8"]));
  });

  it("has no chip list when empty", () => {
    expect(render()).not.toContain("<ul");
  });

  // It shows once a name is typed (E2E), so never without JavaScript, where
  // it could do nothing.
  it("has no Add button in the server render", () => {
    expect(render({ defaultValue: ["Aung"] })).not.toMatch(/>Add<\/button>/);
  });

  it("wires hint and error to the text box and marks it invalid", () => {
    const html = render({
      hint: "You can add more later.",
      error: "“Aung” is in the list twice",
    });
    const box = inputs(html).at(-1) ?? "";
    const describedBy = attr(box, "aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    for (const id of describedBy) expect(html).toContain(`id="${id}"`);
    expect(box).toContain('aria-invalid="true"');
    expect(html).toContain("Error: “Aung” is in the list twice");
  });
});
