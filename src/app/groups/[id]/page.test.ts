import { connection } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { getGroup, getGroupsUpdatedAt } from "@/features/group/service";
import { generateMetadata } from "./page";

// connection() must come before the first query: Prisma calls
// crypto.randomUUID() for a group with many expenses, and Next.js logs an
// error for that while prerendering
// (docs/decisions/forms-and-pages.md › Group page reads after connection()).
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
vi.mock("@/features/group/service", async (original) => ({
  ...(await original<typeof import("@/features/group/service")>()),
  getGroupsUpdatedAt: vi.fn(),
  getGroup: vi.fn(),
}));

const ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.resetAllMocks();
});

test("the group page reads the database only after connection()", async () => {
  let requestArrives = () => {};
  vi.mocked(connection).mockReturnValue(
    new Promise<void>((resolve) => {
      requestArrives = resolve;
    }),
  );
  vi.mocked(getGroupsUpdatedAt).mockResolvedValue({ ok: true, value: {} });
  vi.mocked(getGroup).mockResolvedValue({
    ok: true,
    value: { id: ID, name: "Bagan", currency: "MMK" },
  } as Awaited<ReturnType<typeof getGroup>>);

  const metadata = generateMetadata({
    params: Promise.resolve({ id: ID }),
    searchParams: Promise.resolve({}),
  });
  // Every step that does not wait for connection() has run after this.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(getGroupsUpdatedAt).not.toHaveBeenCalled();
  expect(getGroup).not.toHaveBeenCalled();

  requestArrives();
  expect((await metadata).title).toContain("Bagan");
  expect(getGroup).toHaveBeenCalledOnce();
});
