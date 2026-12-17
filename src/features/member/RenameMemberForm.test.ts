import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MEMBER_NAME_MAX_LENGTH } from "@/lib/limits";
import { RenameMemberForm } from "./RenameMemberForm";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const MEMBER_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

// Server-render to an HTML string: only the first render (Modal closed) is
// visible here; opening, closing and focus are browser behaviour (E2E).
function render(memberName = "Aung"): string {
  return renderToStaticMarkup(
    createElement(RenameMemberForm, {
      groupId: GROUP_ID,
      memberId: MEMBER_ID,
      memberName,
    }),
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

describe("RenameMemberForm", () => {
  it("renders a Rename opener named after the member, before the dialog", () => {
    const html = render("Bo Bo");
    const [beforeDialog] = html.split("<dialog");
    expect(html).toContain("<dialog");
    expect(beforeDialog).toMatch(
      /<button type="button"[^>]*aria-label="Rename Bo Bo"[^>]*>Rename<\/button>/,
    );
  });

  it("renders the dialog closed, titled Rename member", () => {
    const html = render();
    expect(tag(html, /<dialog[^>]*>/)).not.toMatch(/\sopen[\s=>]/);
    expect(html.slice(html.indexOf("<dialog"))).toMatch(
      /<h2[^>]*>Rename member<\/h2>/,
    );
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

  it("hints the 40-character limit and sets no maxlength on the name", () => {
    const html = render();
    expect(html).toContain(`Up to ${MEMBER_NAME_MAX_LENGTH} characters`);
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
    expect(dialog).toMatch(/<button type="button"[^>]*>Remove…<\/button>/);
    // Only the rename form until Remove… switches the view.
    expect(dialog.match(/<form/g)).toHaveLength(1);
    expect(dialog).not.toContain("Remove member");
    expect(dialog.indexOf("Remove…")).toBeLessThan(dialog.indexOf(">Save<"));
  });

  it("renders the opener as a text button, not a filled one", () => {
    const opener = tag(
      render(),
      /<button type="button"[^>]*aria-label="Rename Aung"[^>]*>/,
    );
    expect(attr(opener, "class")).toContain("text-primary");
    expect(attr(opener, "class")).not.toContain("bg-field");
  });

  it("shows no error alert on the first render", () => {
    expect(render()).not.toContain('role="alert"');
  });
});
