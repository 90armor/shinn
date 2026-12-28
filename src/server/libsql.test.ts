import { describe, expect, it } from "vitest";
import { LibsqlAdapter } from "./libsql";

/** A Turso server that answers every request with one SQL error, or a row count. */
function tursoAnswering(error?: { message: string; code: string }) {
  return new LibsqlAdapter({
    url: "libsql://shinn.example",
    authToken: "test-token",
    fetch: async (request: Request) => {
      const { requests } = (await request.json()) as { requests: unknown[] };
      const result = error
        ? { type: "error", error }
        : {
            type: "ok",
            response: {
              type: "execute",
              result: {
                cols: [],
                rows: [],
                affected_row_count: 1,
                last_insert_rowid: null,
              },
            },
          };
      return Response.json({
        baton: null,
        base_url: null,
        results: requests.map(() => result),
      });
    },
  });
}

const statement = {
  sql: 'DELETE FROM "Member"',
  args: [],
  argTypes: [],
};

async function causeOf(error: { message: string; code: string }) {
  const db = await tursoAnswering(error).connect();
  const thrown: unknown = await db.executeRaw(statement).then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return (thrown as { cause?: unknown } | undefined)?.cause;
}

// Turso sends the constraint's name in words only, with no numeric code; the
// member service needs these two kinds (isNameKeyConflict, isMemberInUse).
describe("LibsqlAdapter", () => {
  it.each(["SQLITE_CONSTRAINT", "SQLITE_CONSTRAINT_UNIQUE"])(
    "names the columns of a unique violation sent as %s",
    async (code) => {
      expect(
        await causeOf({
          code,
          message:
            "SQLite error: UNIQUE constraint failed: Member.groupId, Member.nameKey",
        }),
      ).toMatchObject({
        kind: "UniqueConstraintViolation",
        constraint: { fields: ["groupId", "nameKey"] },
      });
    },
  );

  it.each(["SQLITE_CONSTRAINT", "SQLITE_CONSTRAINT_FOREIGNKEY"])(
    "recognises a foreign key violation sent as %s",
    async (code) => {
      expect(
        await causeOf({
          code,
          message: "SQLite error: FOREIGN KEY constraint failed",
        }),
      ).toMatchObject({ kind: "ForeignKeyConstraintViolation" });
    },
  );

  it("leaves any other error as it is", async () => {
    expect(
      await causeOf({
        code: "SQLITE_ERROR",
        message: 'SQLite error: near "DELET": syntax error',
      }),
    ).toMatchObject({ kind: "sqlite" });
  });

  it("passes a result through", async () => {
    const db = await tursoAnswering().connect();
    expect(await db.executeRaw(statement)).toBe(1);
  });
});
