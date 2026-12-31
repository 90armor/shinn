import type { NextRequest, NextResponse } from "next/server";
import { siteOrigin } from "@/server/googleSignIn";

/** Holds the session token; HttpOnly, so no script on the page can read it. */
export const SESSION_COOKIE = "shinn.session";

/**
 * Lax: sent when someone follows a link to a group from a chat, not with
 * another site's requests. Secure wherever the site is on https (the copy at
 * home may be on http).
 */
export function setSessionCookie(
  response: NextResponse,
  request: NextRequest,
  token: string,
  expires: Date,
): void {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: siteOrigin(request.headers).startsWith("https:"),
    path: "/",
    expires,
  });
}
