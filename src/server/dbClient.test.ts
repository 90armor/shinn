import { randomUUID } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
// eslint-disable-next-line no-restricted-imports -- this file tests db.ts itself
import { getDb } from "./db";

// Not in db.test.ts: getDb keeps its client for the whole process.
const holder = globalThis as { __db?: unknown };

afterEach(() => {
  delete holder.__db;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("opens a file: URL as a local file, with no network", async () => {
  const path = join(tmpdir(), `shinn-test-${randomUUID()}.db`);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("DATABASE_URL", `file:${path}`);

  const db = getDb();
  await db.$queryRaw`SELECT 1`;
  await db.$disconnect();

  expect(existsSync(path)).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
  unlinkSync(path);
});

it("reaches a libsql:// URL over https with the token", async () => {
  const sent: Request[] = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    sent.push(request);
    return new Response("{}", { status: 500 });
  });
  vi.stubEnv("DATABASE_URL", "libsql://shinn.example");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "test-token");

  await expect(getDb().$queryRaw`SELECT 1`).rejects.toThrow();

  expect(new URL(sent[0].url).origin).toBe("https://shinn.example");
  expect(sent[0].headers.get("authorization")).toBe("Bearer test-token");
});
