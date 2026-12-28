import { PrismaLibSql } from "@prisma/adapter-libsql/web";

type LibsqlConfig = ConstructorParameters<typeof PrismaLibSql>[0];
type LibsqlClient = ReturnType<PrismaLibSql["createClient"]>;

/** SQLite's own numbers for the two violations a service answers by name. */
const CONSTRAINT_CODES = [
  { words: "UNIQUE constraint failed: ", rawCode: 2067 },
  { words: "FOREIGN KEY constraint failed", rawCode: 787 },
] as const;

/** Adds the missing SQLite number to a driver error, then throws it again. */
function rethrowWithCode(error: unknown): never {
  if (error instanceof Error && !("rawCode" in error && error.rawCode)) {
    const known = CONSTRAINT_CODES.find(({ words }) =>
      error.message.includes(words),
    );
    if (known) Object.assign(error, { rawCode: known.rawCode });
  }
  throw error;
}

/**
 * Prisma's Turso adapter (its HTTP-only build: no native addon to ship). Over
 * HTTP, Turso names a broken constraint in words only, and the adapter looks
 * for SQLite's number, so a unique or foreign key violation would not become
 * P2002 / P2003 and services could not tell it from a crash. This adds the
 * number (docs/decisions/database.md › Turso on Vercel).
 */
export class LibsqlAdapter extends PrismaLibSql {
  override createClient(config: LibsqlConfig): LibsqlClient {
    const client = super.createClient(config);

    const execute = client.execute.bind(client) as (
      ...args: unknown[]
    ) => ReturnType<LibsqlClient["execute"]>;
    client.execute = (...args: unknown[]) =>
      execute(...args).catch(rethrowWithCode);

    const transaction = client.transaction.bind(client);
    client.transaction = async (mode?: "write" | "read" | "deferred") => {
      const tx = await transaction(mode);
      const executeInTx = tx.execute.bind(tx);
      tx.execute = (stmt) => executeInTx(stmt).catch(rethrowWithCode);
      return tx;
    };

    return client;
  }
}
