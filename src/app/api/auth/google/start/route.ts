import { NextResponse, type NextRequest } from "next/server";
import {
  attemptCookieOptions,
  authorizeUrl,
  ATTEMPT_COOKIE,
  googleConfig,
  newAttempt,
  siteOrigin,
  writeAttempt,
} from "@/server/googleSignIn";

/**
 * Sends the browser to Google. A plain link, not a form: the site's CSP
 * (form-action 'self') would stop a form from going on to Google. 404 while
 * no Google keys are set.
 */
export async function GET(request: NextRequest) {
  const config = googleConfig();
  if (!config) return new NextResponse(null, { status: 404 });

  const origin = siteOrigin(request.headers);
  const attempt = newAttempt();
  const response = NextResponse.redirect(authorizeUrl(config, origin, attempt));
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(
    ATTEMPT_COOKIE,
    writeAttempt(attempt),
    attemptCookieOptions(origin),
  );
  return response;
}
