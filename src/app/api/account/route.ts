import { connection, NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, setSessionCookie } from "@/features/account/cookies";
import { toDeviceGroups } from "@/features/account/accountStatus";
import { getAccount, listAccountGroups } from "@/features/account/service";
import type { AppError } from "@/lib/appError";
import { getDb } from "@/server/db";
import { googleConfig } from "@/server/googleSignIn";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Whether signing in is on here, who is signed in, and their list of groups
 * (accountSync.ts reads it). The pages are the same for everyone (a static
 * shell), so the browser asks. A GET, not a Server
 * Action: every POST counts towards the host's rate limit (README › Hosting).
 */
export async function GET(request: NextRequest) {
  // Before the keys are read: with none at build time, "off" would be
  // prerendered and served for good (as /api/health).
  await connection();
  if (!googleConfig()) {
    return NextResponse.json(
      { enabled: false, account: null },
      { headers: NO_STORE },
    );
  }
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const result = await getAccount(getDb(), token);
  if (!result.ok) return withoutAccount(result.error);
  const groups = await listAccountGroups(getDb(), token);
  if (!groups.ok) return withoutAccount(groups.error);

  const { account, renewedUntil } = result.value;
  const response = NextResponse.json(
    { enabled: true, account, groups: toDeviceGroups(groups.value) },
    { headers: NO_STORE },
  );
  if (renewedUntil && token) {
    setSessionCookie(response, request, token, renewedUntil);
  }
  return response;
}

/**
 * Signed out is an answer; a failed look-up is not, so nobody is told that
 * they are signed out because the database was away.
 */
function withoutAccount({ code, message }: AppError) {
  return code === "NOT_FOUND"
    ? NextResponse.json({ enabled: true, account: null }, { headers: NO_STORE })
    : NextResponse.json({ error: message }, { status: 503, headers: NO_STORE });
}
