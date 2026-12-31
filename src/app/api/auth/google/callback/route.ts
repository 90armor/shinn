import { connection, NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, setSessionCookie } from "@/features/account/cookies";
import { signIn, signOut } from "@/features/account/service";
import { getDb } from "@/server/db";
import {
  ATTEMPT_COOKIE,
  ATTEMPT_COOKIE_PATH,
  fetchGoogleClaims,
  googleConfig,
  readAttempt,
  siteOrigin,
} from "@/server/googleSignIn";

/**
 * Where Google sends the browser back: checks that this browser started the
 * sign-in, asks Google who it is, and starts a session. Always ends on Home,
 * with `?signin=done` or `?signin=failed` (SyncAccount.tsx reads it), or with
 * nothing when the person cancelled.
 */
export async function GET(request: NextRequest) {
  // Before the keys are read: with none at build time, "off" would be
  // prerendered and served for good (as /api/health).
  await connection();
  const config = googleConfig();
  if (!config) return new NextResponse(null, { status: 404 });

  const origin = siteOrigin(request.headers);
  const home = (query = "") => {
    const response = NextResponse.redirect(`${origin}/${query}`, 303);
    response.headers.set("Cache-Control", "no-store");
    // One attempt, one return: the same address opened again does nothing.
    response.cookies.set(ATTEMPT_COOKIE, "", {
      path: ATTEMPT_COOKIE_PATH,
      maxAge: 0,
    });
    return response;
  };

  const query = request.nextUrl.searchParams;
  const attempt = readAttempt(request.cookies.get(ATTEMPT_COOKIE)?.value);
  if (!attempt || query.get("state") !== attempt.state) {
    return home("?signin=failed");
  }
  if (query.get("error") === "access_denied") return home();
  const code = query.get("code");
  if (!code) return home("?signin=failed");

  const claims = await fetchGoogleClaims(
    config,
    origin,
    attempt,
    code,
    new Date(),
  );
  if (!claims.ok) return home("?signin=failed");
  const session = await signIn(getDb(), claims.value);
  if (!session.ok) return home("?signin=failed");

  // The session this one replaces in the cookie would otherwise live on. If
  // this fails it is logged, and that session ends 90 days after its last use.
  await signOut(getDb(), request.cookies.get(SESSION_COOKIE)?.value);
  const response = home("?signin=done");
  const { token, expiresAt } = session.value;
  setSessionCookie(response, request, token, expiresAt);
  return response;
}
