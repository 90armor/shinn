import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MemberItem } from "./MemberItem";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const MEMBER_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

// Server-render to an HTML string: only the first render (Modal closed) is
// visible here; opening, closing and focus are browser behaviour (E2E).
function render(
  memberName = "Aung",
  detail?: ComponentProps<typeof MemberItem>["detail"],
): string {
  return renderToStaticMarkup(
    createElement(
      MemberItem,
      // children comes as createElement's third argument (react/no-children-prop);
      // the cast tells TypeScript it is there.
      {
        groupId: GROUP_ID,
        memberId: MEMBER_ID,
        memberName,
        detail,
      } as ComponentProps<typeof MemberItem>,
      createElement("span", null, memberName),
    ),
  );
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

function tag(html: string, pattern: RegExp): string {
  const found = html.match(pattern)?.[0];
  if (!found)
    throw new Error(`No match for ${pattern} in ${html.slice(0, 120)}…`);
  return found;
}

describe("MemberItem", () => {
  it("renders the row as one button holding the given content and a chevron, before the dialog", () => {
    const html = render("Bo Bo");
    const [beforeDialog] = html.split("<dialog");
    expect(html).toContain("<dialog");
    expect(beforeDialog).toMatch(
      /^<button type="button"[^>]*><span>Bo Bo<\/span><span[^>]*><svg/,
    );
    expect(beforeDialog).not.toContain("aria-label");
  });

  it("renders the dialog closed, titled Edit member", () => {
    const html = render();
    expect(tag(html, /<dialog[^>]*>/)).not.toMatch(/\sopen[\s=>]/);
    expect(html.slice(html.indexOf("<dialog"))).toMatch(
      /<h2[^>]*>Edit member<\/h2>/,
    );
  });

  it("holds no name or amount of the detail view while closed", () => {
    const net = { amount: -500n, currency: "USD" as const };
    const html = render("Aung", {
      net,
      expenses: [],
      settlements: [],
      transfers: [],
    });
    const dialog = html.slice(html.indexOf("<dialog"));
    expect(dialog).toMatch(/<h2[^>]*>Edit member<\/h2>/);
    expect(dialog).not.toMatch(/How it adds up|5\.00/);
  });

  it("starts the name field from the member's current name", () => {
    const html = render("အောင်အောင်");
    const input = tag(html, /<input[^>]*name="name"[^>]*>/);
    expect(attr(input, "value")).toBe("အောင်အောင်");
    expect(html).toMatch(/<label[^>]*>Member name<\/label>/);
  });

  it("puts both hidden ids and the name in a form inside the dialog", () => {
    const html = render();
    const form = tag(
      html.slice(html.indexOf("<dialog")),
      /<form[^>]*>[\s\S]*?<\/form>/,
    );
    expect(form).toContain(
      `<input type="hidden" name="groupId" value="${GROUP_ID}"/>`,
    );
    expect(form).toContain(
      `<input type="hidden" name="memberId" value="${MEMBER_ID}"/>`,
    );
    expect(form).toMatch(/<input[^>]*name="name"/);
  });

  it("does not mention the length limit and sets no maxlength on the name", () => {
    const html = render();
    expect(html).not.toMatch(/Up to \d+ characters/);
    expect(tag(html, /<input[^>]*name="name"[^>]*>/)).not.toMatch(
      /\smaxlength=/i,
    );
  });

  it("ties the footer Save button to the form with form={id}", () => {
    const html = render();
    const formId = attr(tag(html, /<form[^>]*>/), "id");
    const submit = tag(html, /<button[^>]*type="submit"[^>]*>[^<]*<\/button>/);
    expect(attr(submit, "form")).toBe(formId);
    expect(submit).toMatch(/>Save<\/button>$/);
    expect(html.indexOf(submit)).toBeGreaterThan(html.indexOf("</form>"));
  });

  it("holds Remove in the dialog footer (Remove…), with no confirmation until it is pressed", () => {
    const html = render();
    const [beforeDialog, dialog] = html.split("<dialog");
    expect(beforeDialog).not.toContain("Remove");
    expect(dialog).toMatch(
      /<button type="button"[^>]*class="[^"]*\bbg-danger-subtle\b[^"]*\bsm:mr-auto\b[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)Remove…<\/button>/,
    );
    // Only the rename form until Remove… switches the view.
    expect(dialog.match(/<form/g)).toHaveLength(1);
    expect(dialog).not.toContain("Remove member");
    expect(dialog.indexOf("Remove…")).toBeLessThan(dialog.indexOf(">Save<"));
  });

  it("shows no error alert on the first render", () => {
    expect(render()).not.toContain('role="alert"');
  });
});
