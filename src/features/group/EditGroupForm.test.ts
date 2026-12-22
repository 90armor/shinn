import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CurrencyCode } from "@/lib/currency";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/limits";
import { EditGroupForm } from "./EditGroupForm";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

// Server-render to an HTML string: runs in the node test environment, no jsdom.
// Only the first render is visible here; opening, closing and focus are
// browser behaviour (E2E).
function render(
  name = "Trip to Bagan",
  currency: CurrencyCode = "MMK",
): string {
  return renderToStaticMarkup(
    createElement(EditGroupForm, { groupId: GROUP_ID, name, currency }),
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

describe("EditGroupForm", () => {
  // A pencil icon alone (Su, 2026-12-17): the name and tooltip say Edit group.
  it("renders a pencil icon opener named Edit group, before the dialog", () => {
    const html = render();
    const [beforeDialog] = html.split("<dialog");
    expect(html).toContain("<dialog");
    const opener =
      beforeDialog.match(
        /<button type="button"[^>]*>[\s\S]*?<\/button>/,
      )?.[0] ?? "";
    expect(opener).toContain('aria-label="Edit group"');
    expect(opener).toContain('title="Edit group"');
    expect(opener).toMatch(/<svg aria-hidden="true"/);
  });

  // The opener sits next to a possibly long title in a flex row.
  it("keeps the opener from shrinking below its text", () => {
    const opener = tag(render(), /<button[^>]*aria-label="Edit group"[^>]*>/);
    expect(attr(opener, "class")).toMatch(/\bshrink-0\b/);
  });

  it("renders the dialog closed, titled Edit group", () => {
    const html = render();
    expect(tag(html, /<dialog[^>]*>/)).not.toMatch(/\sopen[\s=>]/);
    expect(html.slice(html.indexOf("<dialog"))).toContain("Edit group");
  });

  it("starts the name field from the group's current name", () => {
    const html = render("ပုဂံ ခရီးစဉ်");
    const input = tag(html, /<input[^>]*name="name"[^>]*>/);
    expect(attr(input, "value")).toBe("ပုဂံ ခရီးစဉ်");
    expect(html).toMatch(/<label[^>]*>Group name<\/label>/);
  });

  it("puts the hidden groupId and the name in a form inside the dialog", () => {
    const html = render();
    const dialogBody = html.slice(html.indexOf("<dialog"));
    const form = tag(dialogBody, /<form[^>]*>[\s\S]*?<\/form>/);
    expect(attr(tag(form, /<form[^>]*>/), "id")).toBeTruthy();
    expect(form).toContain(
      `<input type="hidden" name="groupId" value="${GROUP_ID}"/>`,
    );
    expect(form).toMatch(/<input[^>]*name="name"/);
  });

  it("hints the 60-character limit and sets no maxlength on the name", () => {
    const html = render();
    expect(html).toContain(`Up to ${GROUP_NAME_MAX_LENGTH} characters`);
    // HTML maxlength counts code units, so it would stop a Burmese name early;
    // the server counts visible characters.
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

  // The delete confirmation is a second view of the same Modal (opened from
  // this button); its text and the delete itself are browser behaviour (E2E).
  it("offers a Delete group… button in the footer, which is not a submit", () => {
    const html = render();
    const button = tag(
      html,
      /<button[^>]*>(?:<svg(?:(?!<\/svg>).)*<\/svg>)?Delete group…<\/button>/,
    );
    expect(attr(button, "type")).toBe("button");
    expect(attr(button, "class")).toMatch(
      /\bbg-danger-subtle\b.*\bsm:mr-auto\b/,
    );
    expect(html.indexOf(button)).toBeGreaterThan(html.indexOf("</form>"));
    // The first render is the edit view: no delete form or red button yet.
    expect(html).not.toContain(">Delete group</button>");
  });

  // Decision 7 (UI review item 6, 2026-12-21): the currency shows, read-only,
  // with a padlock and the reason; it is not a field, so nothing posts it.
  it.each<CurrencyCode>(["MMK", "USD"])(
    "shows the %s currency read-only under the name",
    (currency) => {
      const html = render("Office", currency);
      const form = tag(html, /<form[\s\S]*?<\/form>/);
      expect(form).toContain(">Currency<");
      expect(form).toContain(
        "Set when the group was made. It can&#x27;t change.",
      );
      expect(form).toMatch(
        new RegExp(`<svg aria-hidden="true"[\\s\\S]*?</svg>${currency}<`),
      );
      expect(form.indexOf('name="name"')).toBeLessThan(
        form.indexOf(">Currency<"),
      );
      expect(form).not.toMatch(/name="currency"/);
    },
  );

  it("shows no error alert on the first render", () => {
    expect(render()).not.toContain('role="alert"');
  });
});
