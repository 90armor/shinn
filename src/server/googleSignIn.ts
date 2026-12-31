import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { appError } from "@/lib/appError";
import { fail, ok, type Result } from "@/lib/result";

/**
 * Sign in with Google: OpenID Connect's authorization code flow with PKCE, on
 * Node's own crypto and fetch (docs/decisions/accounts.md › Google sign-in
 * without a package). Endpoints:
 * https://accounts.google.com/.well-known/openid-configuration
 */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const CALLBACK_PATH = "/api/auth/google/callback";
const TOKEN_TIMEOUT_MS = 10_000;

export type GoogleConfig = Readonly<{ clientId: string; clientSecret: string }>;

/** null when the keys are not set: signing in is then off, the rest works. */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/**
 * The address the browser used. Behind a proxy (Vercel, Tailscale) only the
 * forwarded headers know it. A made-up one gets nobody anywhere: Google
 * returns only to the addresses registered for this client.
 */
export function siteOrigin(headers: Headers): string {
  const first = (name: string) => headers.get(name)?.split(",")[0].trim();
  const host = first("x-forwarded-host") || headers.get("host");
  return `${first("x-forwarded-proto") || "http"}://${host}`;
}

/**
 * The three secrets of one sign-in, kept in the browser's cookie until Google
 * returns: `state` ties the return to this browser, `nonce` the ID token to
 * this attempt, and `verifier` (PKCE) the code to whoever asked for it.
 */
export type SignInAttempt = Readonly<{
  state: string;
  nonce: string;
  verifier: string;
}>;

const secret = () => randomBytes(32).toString("base64url");

export const newAttempt = (): SignInAttempt => ({
  state: secret(),
  nonce: secret(),
  verifier: secret(),
});

/** Cookie text; a "." never occurs in base64url. */
export const writeAttempt = ({ state, nonce, verifier }: SignInAttempt) =>
  [state, nonce, verifier].join(".");

export function readAttempt(raw: string | undefined): SignInAttempt | null {
  const match = raw?.match(/^([\w-]{43})\.([\w-]{43})\.([\w-]{43})$/);
  return match
    ? { state: match[1], nonce: match[2], verifier: match[3] }
    : null;
}

export const ATTEMPT_COOKIE = "shinn.signin";
/** Sent only to the two sign-in routes. */
export const ATTEMPT_COOKIE_PATH = "/api/auth/google";

/** Lax, not Strict: Google's page is another site, and must bring it back. */
export const attemptCookieOptions = (origin: string) =>
  ({
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https:"),
    path: ATTEMPT_COOKIE_PATH,
    maxAge: 10 * 60,
  }) as const;

/** Google's page, where the person picks an account. */
export function authorizeUrl(
  config: GoogleConfig,
  origin: string,
  attempt: SignInAttempt,
): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: origin + CALLBACK_PATH,
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256")
      .update(attempt.verifier)
      .digest("base64url"),
    code_challenge_method: "S256",
    // Someone with two Google accounts gets to choose, also after signing out.
    prompt: "select_account",
  }).toString();
  return url.href;
}

const tokenAnswerSchema = z.object({ id_token: z.string() });

/** The claims that are checked; the rest goes on to the account service. */
const claimsSchema = z.looseObject({
  iss: z.string(),
  aud: z.string(),
  exp: z.number(),
  nonce: z.string(),
});

/**
 * Trades the code for an ID token and returns its claims (who signed in),
 * unchecked beyond that they are for this client and this attempt. The
 * token's signature is not checked: it comes straight from Google over TLS,
 * which Google's OpenID Connect guide accepts. Never pass this function a
 * token that came by another way. Any failure is logged without the code or
 * the token.
 */
export async function fetchGoogleClaims(
  config: GoogleConfig,
  origin: string,
  attempt: SignInAttempt,
  code: string,
  now: Date,
): Promise<Result<Record<string, unknown>>> {
  try {
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        code_verifier: attempt.verifier,
        grant_type: "authorization_code",
        redirect_uri: origin + CALLBACK_PATH,
      }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Google answered ${response.status}`);
    const { id_token } = tokenAnswerSchema.parse(await response.json());
    const claims = claimsSchema.parse(
      JSON.parse(Buffer.from(id_token.split(".")[1], "base64url").toString()),
    );
    if (!ISSUERS.includes(claims.iss)) throw new Error("wrong issuer");
    if (claims.aud !== config.clientId) throw new Error("wrong audience");
    if (claims.nonce !== attempt.nonce) throw new Error("wrong nonce");
    if (claims.exp * 1000 <= now.getTime()) throw new Error("expired token");
    return ok(claims);
  } catch (error) {
    console.error("[account] Google sign-in failed:", error);
    return fail(appError("UNEXPECTED", "Could not sign in with Google."));
  }
}
