// Applies pending migrations to the hosted Turso database. Vercel runs it
// before every build (vercel.json); a failure stops the deploy, so the version
// that is already live stays up.
import { join } from "node:path";
import { PrismaLibSql } from "@prisma/adapter-libsql/web";
import {
  applyMigrations,
  checkForeignKeysOn,
  tursoConfig,
} from "../src/server/tursoMigrations.ts";

const db = await new PrismaLibSql(tursoConfig(process.env)).connect();
const applied = await applyMigrations(
  db,
  join(import.meta.dirname, "..", "prisma", "migrations"),
);
await checkForeignKeysOn(db);
await db.dispose();
console.log(
  applied.length > 0
    ? `[migrate] applied: ${applied.join(", ")}`
    : "[migrate] nothing to apply",
);
