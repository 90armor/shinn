import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AccountButton,
  AccountDetails,
  type AccountView,
} from "./AccountButton";
import { SignInOffer } from "./SignIn";

const SU = { name: "Su Myat", email: "su@example.com" };

describe("AccountButton", () => {
  it("shows the initials, the name and where the groups are; the email only in its dialog", () => {
    const html = renderToStaticMarkup(
      createElement(AccountButton, { account: SU }),
    );
    expect(html).toMatch(/<button [^>]*aria-haspopup="dialog"/);
    expect(html).toMatch(/<span aria-hidden="true"[^>]*>SM<\/span>/);
    expect(html).toContain(">Su Myat</span>");
    expect(html).toContain(">Groups saved to account</span>");
    expect(html).not.toContain("su@example.com");
  });
});

describe("AccountDetails", () => {
  const details = (view: AccountView, error: string | null = null) =>
    renderToStaticMarkup(
      createElement(AccountDetails, { account: SU, view, error }),
    );

  it("says who is signed in and what signing out does", () => {
    const html = details("account");
    expect(html).toContain("su@example.com · Google");
    expect(html).toContain(
      "Signing out takes your groups off this device. They stay in your account.",
    );
    expect(html).not.toContain('role="alert"');
  });

  it("says what deleting the account deletes, and what it does not", () => {
    const html = details("delete");
    expect(html).toContain(
      "Your name, email and saved list are deleted from Shinn, and you are signed out everywhere.",
    );
    expect(html).toContain("The groups themselves stay");
  });

  it("shows why it failed", () => {
    expect(details("delete", "Not signed in")).toMatch(
      /<p role="alert"[^>]*>Error: Not signed in<\/p>/,
    );
  });

  it("does without an email", () => {
    const html = renderToStaticMarkup(
      createElement(AccountDetails, {
        account: { name: "Su", email: null },
        view: "account",
        error: null,
      }),
    );
    expect(html).toContain(">Google</p>");
  });
});

describe("SignInOffer", () => {
  const html = renderToStaticMarkup(
    createElement(SignInOffer, { inApp: false }),
  );

  // next/link would prefetch it, and the CSP stops a form (accounts.md).
  it("goes to Google by a plain link", () => {
    expect(html).toMatch(
      /<a href="\/api\/auth\/google\/start"[^>]*>.*Continue with Google<\/a>/,
    );
    expect(html).not.toContain("<form");
  });

  it("says what happens to the groups, friends and what Google tells", () => {
    expect(html).toContain("The groups on this device are added");
    expect(html).toContain("Friends don&#x27;t need an account.");
    expect(html).toContain(
      "keeps only your name, email and account ID from Google",
    );
  });

  it("points to Safari or Chrome inside a chat app, and keeps the button", () => {
    const inApp = renderToStaticMarkup(
      createElement(SignInOffer, { inApp: true }),
    );
    expect(inApp).toContain("Open Shinn in Safari or Chrome first.");
    expect(inApp).toContain("Continue with Google");
    expect(html).not.toContain("Safari");
  });
});
