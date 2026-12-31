// The whole sign-in through its three routes, with Google's answer faked: the
// checks that keep someone else's sign-in out live in the routes, so they are
// tested here and not left to an E2E test (Google's page can't run in one).
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addAccountGroups } from "@/features/account/service";
import { siteOrigin } from "@/server/googleSignIn";
import { createTestDb, type TestDb } from "@/server/testDb";
import { GET as account } from "../../account/route";
import { GET as callback } from "./callback/route";
import { GET as start } from "./start/route";

const shared = vi.hoisted(() => ({ db: undefined as unknown }));
const connection = vi.hoisted(() => vi.fn(async () => {}));
// It works only inside a running Next.js.
vi.mock("next/server", async (original) => ({
  ...(await original<object>()),
  connection,
}));
vi.mock("@/server/db", async (original) => ({
  ...(await original<object>()),
  getDb: () => shared.db,
}));

const SITE = "https://shinn.test";
const NOW = Date.parse("2026-12-31T05:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

let testDb: TestDb;
let errorSpy: ReturnType<typeof vi.spyOn>;
const google = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("GOOGLE_CLIENT_ID", "client-1");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret-1");
  vi.stubGlobal("fetch", google);
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  testDb = createTestDb();
  shared.db = testDb.db;
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  google.mockReset();
  errorSpy.mockRestore();
  await testDb.cleanup();
});

/** A request as a proxy passes it on, with this browser's cookies. */
function request(
  path: string,
  cookies: Record<string, string> = {},
  proto = "https",
) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: {
      host: "localhost:3000",
      "x-forwarded-host": "shinn.test",
      "x-forwarded-proto": proto,
      cookie: Object.entries(cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join("; "),
    },
  });
}

/** Google's token answer, with these claims over the right ones. */
function googleSays(nonce: string, claims: Record<string, unknown> = {}) {
  const payload = {
    iss: "https://accounts.google.com",
    aud: "client-1",
    exp: NOW / 1000 + 3600,
    nonce,
    sub: "g-su",
    name: "Su Myat",
    email: "su@example.com",
    ...claims,
  };
  const part = (data: object) =>
    Buffer.from(JSON.stringify(data)).toString("base64url");
  google.mockImplementation(async () =>
    Response.json({
      id_token: `${part({ alg: "RS256" })}.${part(payload)}.sig`,
    }),
  );
}

/** Presses "Sign in": what Google is asked, and the cookie this browser keeps. */
async function begin() {
  const response = await start(request("/api/auth/google/start"));
  const url = new URL(response.headers.get("location")!);
  const cookie = response.cookies.get("shinn.signin")!;
  return {
    response,
    url,
    cookie,
    state: url.searchParams.get("state")!,
    nonce: url.searchParams.get("nonce")!,
    cookies: { "shinn.signin": cookie.value } as Record<string, string>,
  };
}

const back = (query: Record<string, string>, cookies: Record<string, string>) =>
  callback(
    request(`/api/auth/google/callback?${new URLSearchParams(query)}`, cookies),
  );

const sessions = () => testDb.db.session.count();

describe("with no Google keys", () => {
  it("signing in is off and nothing else changes", async () => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect((await start(request("/api/auth/google/start"))).status).toBe(404);
    expect((await back({}, {})).status).toBe(404);
    const answer = await account(request("/api/account"));
    expect(await answer.json()).toEqual({ enabled: false, account: null });
  });
});

// Without this, `next build` runs a GET route once and serves that answer for
// good: "off", as a build has no keys (seen on 2026-12-31).
it.each([
  ["start", start, "/api/auth/google/start"],
  ["callback", callback, "/api/auth/google/callback"],
  ["account", account, "/api/account"],
])("%s waits for a request before it reads the keys", async (_n, GET, path) => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "");
  connection.mockImplementationOnce(async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "client-1");
  });
  const answer = await GET(request(path));
  expect(answer.status).not.toBe(404);
  if (path === "/api/account") {
    expect(await answer.json()).toMatchObject({ enabled: true });
  }
});

describe("start", () => {
  it("sends the browser to Google with new secrets each time", async () => {
    const { response, url, cookie } = await begin();
    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    const [state, nonce, verifier] = cookie.value.split(".");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-1",
      redirect_uri: `${SITE}/api/auth/google/callback`,
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    expect(url.href).not.toContain(verifier);
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/api/auth/google",
      maxAge: 600,
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await begin()).cookie.value).not.toBe(cookie.value);
  });

  it("keeps the cookie usable on a copy at home without https", async () => {
    const response = await start(request("/api/auth/google/start", {}, "http"));
    expect(response.cookies.get("shinn.signin")!.secure).toBeFalsy();
  });
});

describe("callback", () => {
  it("signs in, and the account route then knows who it is", async () => {
    const attempt = await begin();
    googleSays(attempt.nonce);
    const response = await back(
      { state: attempt.state, code: "code-1" },
      attempt.cookies,
    );

    expect(response.headers.get("location")).toBe(`${SITE}/?signin=done`);
    expect(response.cookies.get("shinn.signin")).toMatchObject({
      value: "",
      maxAge: 0,
      path: "/api/auth/google",
    });
    const session = response.cookies.get("shinn.session")!;
    expect(session).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      expires: new Date(NOW + 90 * DAY),
    });

    const [url, sent] = google.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(sent!.body as URLSearchParams)).toEqual({
      client_id: "client-1",
      client_secret: "secret-1",
      code: "code-1",
      code_verifier: attempt.cookie.value.split(".")[2],
      grant_type: "authorization_code",
      redirect_uri: `${SITE}/api/auth/google/callback`,
    });

    const answer = await account(
      request("/api/account", { "shinn.session": session.value }),
    );
    expect(await answer.json()).toEqual({
      enabled: true,
      account: { name: "Su Myat", email: "su@example.com" },
      groups: [],
    });
    expect(answer.headers.get("cache-control")).toBe("no-store");
    expect(answer.cookies.get("shinn.session")).toBeUndefined();
  });

  it("replaces this browser's old session", async () => {
    let cookies: Record<string, string> = {};
    for (let round = 0; round < 2; round++) {
      const attempt = await begin();
      googleSays(attempt.nonce);
      const response = await back(
        { state: attempt.state, code: "c" },
        { ...attempt.cookies, ...cookies },
      );
      cookies = {
        "shinn.session": response.cookies.get("shinn.session")!.value,
      };
    }
    expect(await sessions()).toBe(1);
  });

  it("goes home without a word when the person cancels", async () => {
    const attempt = await begin();
    const response = await back(
      { state: attempt.state, error: "access_denied" },
      attempt.cookies,
    );
    expect(response.headers.get("location")).toBe(`${SITE}/`);
    expect(google).not.toHaveBeenCalled();
  });

  it("does not ask Google when the return is not this browser's", async () => {
    const mine = await begin();
    const theirs = await begin();
    const code = "their-code";
    for (const response of [
      await back({ state: theirs.state, code }, mine.cookies),
      await back({ state: mine.state, code }, {}),
      await back({ code }, mine.cookies),
      await back({ state: "", code }, { "shinn.signin": ".." }),
      await back({ state: mine.state }, mine.cookies),
      await back({ state: mine.state, error: "server_error" }, mine.cookies),
    ]) {
      expect(response.headers.get("location")).toBe(`${SITE}/?signin=failed`);
      expect(response.cookies.get("shinn.session")).toBeUndefined();
    }
    expect(google).not.toHaveBeenCalled();
    expect(await sessions()).toBe(0);
  });

  it.each<[string, Record<string, unknown>]>([
    ["another attempt", { nonce: "other" }],
    ["another app", { aud: "client-2" }],
    ["another issuer", { iss: "https://evil.example" }],
    ["the past", { exp: NOW / 1000 }],
    ["nobody", { sub: undefined }],
  ])("refuses an ID token for %s", async (_title, claims) => {
    const attempt = await begin();
    googleSays(attempt.nonce, claims);
    const response = await back(
      { state: attempt.state, code: "c" },
      attempt.cookies,
    );
    expect(response.headers.get("location")).toBe(`${SITE}/?signin=failed`);
    expect(await sessions()).toBe(0);
  });

  it.each<[string, () => Promise<Response>]>([
    ["refuses the code", async () => new Response("{}", { status: 400 })],
    ["answers nonsense", async () => new Response("<html>")],
    ["has no ID token", async () => Response.json({})],
    ["can't be reached", () => Promise.reject(new TypeError("fetch failed"))],
  ])("fails kindly when Google %s", async (_title, answer) => {
    const attempt = await begin();
    google.mockImplementation(answer);
    const response = await back(
      { state: attempt.state, code: "c-secret" },
      attempt.cookies,
    );
    expect(response.headers.get("location")).toBe(`${SITE}/?signin=failed`);
    expect(await sessions()).toBe(0);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("c-secret");
  });
});

describe("siteOrigin", () => {
  it.each<[Record<string, string>, string]>([
    [{ host: "127.0.0.1:3100" }, "http://127.0.0.1:3100"],
    [
      {
        host: "localhost:3000",
        "x-forwarded-host": "shinn.test, inner",
        "x-forwarded-proto": "https, http",
      },
      "https://shinn.test",
    ],
  ])("%j", (headers, origin) => {
    expect(siteOrigin(new Headers(headers))).toBe(origin);
  });
});

it("says it failed when the database is away after Google said yes", async () => {
  const attempt = await begin();
  googleSays(attempt.nonce, { iss: "accounts.google.com" });
  shared.db = { $transaction: () => Promise.reject(new Error("away")) };
  const response = await back(
    { state: attempt.state, code: "c" },
    attempt.cookies,
  );
  expect(response.headers.get("location")).toBe(`${SITE}/?signin=failed`);
});

describe("the account route", () => {
  it("says nobody is signed in for no cookie and a made-up one", async () => {
    const none: Record<string, string> = {};
    for (const cookies of [none, { "shinn.session": "A".repeat(43) }]) {
      const answer = await account(request("/api/account", cookies));
      expect(await answer.json()).toEqual({ enabled: true, account: null });
    }
  });

  it("gives the cookie its 90 days again", async () => {
    const attempt = await begin();
    googleSays(attempt.nonce);
    const { value } = (
      await back({ state: attempt.state, code: "c" }, attempt.cookies)
    ).cookies.get("shinn.session")!;
    vi.setSystemTime(NOW + 2 * DAY);
    const answer = await account(
      request("/api/account", { "shinn.session": value }),
    );
    expect(answer.cookies.get("shinn.session")).toMatchObject({
      value,
      expires: new Date(NOW + 92 * DAY),
    });
  });

  it("gives the signed-in person's own groups, with the time as text", async () => {
    const cookieOf = async (sub: string) => {
      const attempt = await begin();
      googleSays(attempt.nonce, { sub });
      return (
        await back({ state: attempt.state, code: "c" }, attempt.cookies)
      ).cookies.get("shinn.session")!.value;
    };
    const [su, aung] = [await cookieOf("g-su"), await cookieOf("g-aung")];
    const { db } = testDb;
    const { id } = await db.group.create({
      data: { name: "Bagan", currency: "MMK" },
    });
    await addAccountGroups(db, su, [{ id, me: null }]);

    const groupsOf = async (value: string) => {
      const answer = await account(
        request("/api/account", { "shinn.session": value }),
      );
      return (await answer.json()).groups;
    };
    expect(await groupsOf(su)).toEqual([
      { id, name: "Bagan", updatedAt: new Date(NOW).toISOString(), me: null },
    ]);
    expect(await groupsOf(aung)).toEqual([]);
  });

  it("does not call a list that failed to load an empty one", async () => {
    const attempt = await begin();
    googleSays(attempt.nonce);
    const { value } = (
      await back({ state: attempt.state, code: "c" }, attempt.cookies)
    ).cookies.get("shinn.session")!;
    shared.db = {
      session: testDb.db.session,
      $transaction: () => Promise.reject(new Error("away")),
    };
    const answer = await account(
      request("/api/account", { "shinn.session": value }),
    );
    expect(answer.status).toBe(503);
  });

  it("does not call a failed look-up signed out", async () => {
    shared.db = {
      session: { findUnique: () => Promise.reject(new Error("away")) },
    };
    const answer = await account(
      request("/api/account", { "shinn.session": "A".repeat(43) }),
    );
    expect(answer.status).toBe(503);
  });
});
