import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";
import { describe, expect, it } from "vitest";
import { HTML_LIMITED_BOTS, securityHeaders } from "./httpConfig";

const headers = (isDev = false) =>
  Object.fromEntries(securityHeaders(isDev).map((h) => [h.key, h.value]));

/** The policy as directive -> its values. */
const csp = (isDev = false) =>
  Object.fromEntries(
    (headers(isDev)["Content-Security-Policy"] ?? "")
      .split("; ")
      .map((part) => {
        const [name, ...values] = part.split(" ");
        return [name, values.join(" ")];
      }),
  );

describe("HTML_LIMITED_BOTS", () => {
  // The option replaces Next's list. Fails when a Next update changes that
  // list: copy the new one, keep Viber.
  it("is Next's own list plus Viber", () => {
    expect(HTML_LIMITED_BOTS.source).toBe(
      `${HTML_LIMITED_BOT_UA_RE.source}|Viber`,
    );
  });
});

describe("securityHeaders", () => {
  it("allows only this site's own files, and no frame around the app", () => {
    expect(csp()).toEqual({
      "default-src": "'self'",
      "script-src": "'self' 'unsafe-inline'",
      "style-src": "'self' 'unsafe-inline'",
      "img-src": "'self' data: blob:",
      "object-src": "'none'",
      "base-uri": "'none'",
      "form-action": "'self'",
      "frame-ancestors": "'none'",
    });
  });

  it("allows eval in development only (React's debugging needs it)", () => {
    expect(csp(true)["script-src"]).toBe(
      "'self' 'unsafe-inline' 'unsafe-eval'",
    );
    expect(csp(false)["script-src"]).not.toContain("unsafe-eval");
  });

  // The group's URL is the key to the group. same-origin, not no-referrer:
  // that one makes a form posted without JavaScript send "Origin: null", which
  // Next refuses for a Server Action.
  it("never sends a group's URL to another site", () => {
    expect(headers()["Referrer-Policy"]).toBe("same-origin");
  });

  it("stops type guessing and turns off what the app never asks for", () => {
    expect(headers()["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers()["Permissions-Policy"]).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });
});
