// Every model id in prisma/schema.prisma is a random UUID v4: signing in
// opens no group, so the id in a URL is the only access control
// (docs/FEATURE_PATTERN.md › Security). This reads the schema as text, in
// `prisma format` layout (docs/decisions/database.md › UUID v4 ids).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A `//` comment, but not a `//` inside a quoted string.
const COMMENT = /^((?:[^"/]|"(?:[^"\\]|\\.)*"|\/(?!\/))*)\/\/.*$/gm;
const STRING = /"(?:[^"\\\n]|\\.)*"/g;
const MODEL = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;

/** One message per id that breaks the rule; an empty list when none does. */
function idProblems(schema: string): string[] {
  // Strings are emptied, so text inside one can't pass for an attribute.
  const code = schema.replace(COMMENT, "$1").replace(STRING, '""');
  const models = [...code.matchAll(MODEL)];
  const problems: string[] = [];
  if (models.length === 0) problems.push("no model found in the schema");
  for (const [, name, body] of models) {
    const lines = body.split("\n").map((line) => line.trim());
    const fields = lines.filter((line) => !line.startsWith("@@"));
    const ids = fields.filter((line) => /(?<!@)@id\b/.test(line));
    const composite = lines.find((line) => line.startsWith("@@id"));
    if (ids.length === 0 && !composite) {
      problems.push(`${name}: no @id or @@id`);
    }
    for (const line of ids) {
      const [field, type] = line.split(/\s+/);
      if (type !== "String" || !/@default\(\s*uuid\(4\)\s*\)/.test(line)) {
        problems.push(
          `${name}.${field}: @id must be String with @default(uuid(4))`,
        );
      }
    }
    if (composite) problems.push(...compositeProblems(name, composite, fields));
  }
  return problems;
}

/** A composite id may only be made of relation fields that reference an `id`. */
function compositeProblems(
  name: string,
  composite: string,
  fields: string[],
): string[] {
  const list = /^@@id\(\s*(?:fields:\s*)?\[([^\]]+)\]/.exec(composite);
  if (!list) return [`${name}: @@id field list cannot be read`];
  const foreignKeys = fields
    .filter((line) => /references:\s*\[\s*id\s*\]/.test(line))
    .flatMap((line) => names(/\bfields:\s*\[([^\]]+)\]/.exec(line)?.[1] ?? ""));
  return names(list[1])
    .filter((field) => !foreignKeys.includes(field))
    .map(
      (field) =>
        `${name}.${field}: @@id field must be a relation field that references id`,
    );
}

const names = (list: string) =>
  list
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

const model = (name: string, ...lines: string[]) =>
  [`model ${name} {`, ...lines.map((line) => `  ${line}`), "}"].join("\n");

const uuidId = "id String @id @default(uuid(4))";
/** A model whose id is made of two other models' ids, like ExpenseParticipant. */
const pair = (...last: string[]) =>
  model(
    "Pair",
    "aId String",
    "bId String",
    "a A @relation(fields: [aId], references: [id])",
    "b B @relation(fields: [bId], references: [id])",
    ...last,
  );

const notUuid4 = "M.id: @id must be String with @default(uuid(4))";
const noId = (name: string) => `${name}: no @id or @@id`;
const notRelation = (field: string) =>
  `Pair.${field}: @@id field must be a relation field that references id`;

describe("idProblems", () => {
  it.each<[title: string, schema: string, problem: string]>([
    ["an empty schema", "", "no model found in the schema"],
    ["only @unique", model("M", "code String @unique"), noId("M")],
    [
      "autoincrement",
      model("M", "id Int @id @default(autoincrement())"),
      notUuid4,
    ],
    ["cuid", model("M", "id String @id @default(cuid())"), notUuid4],
    ["uuid()", model("M", "id String @id @default(uuid())"), notUuid4],
    ["uuid(7)", model("M", "id String @id @default(uuid(7))"), notUuid4],
    ["no default", model("M", "id String @id"), notUuid4],
    ["not a String", model("M", "id Int @id @default(uuid(4))"), notUuid4],
    [
      "uuid(4) only in a comment",
      model("M", "id String @id // @default(uuid(4))"),
      notUuid4,
    ],
    [
      "an @id only in a comment",
      model("M", "code String // @id @default(uuid(4))"),
      noId("M"),
    ],
    [
      "uuid(4) only inside a string",
      model("M", 'id String @id(map: "@default(uuid(4))") @default(cuid())'),
      notUuid4,
    ],
    [
      "@@id over a plain field",
      pair("code String", "@@id([aId, code])"),
      notRelation("code"),
    ],
    [
      "@@id over a field named only in references",
      pair("@@id([aId, id])"),
      notRelation("id"),
    ],
    [
      "@@id over a relation to a non-id field",
      pair(
        "cCode String",
        "c C @relation(fields: [cCode], references: [code])",
        "@@id([aId, cCode])",
      ),
      notRelation("cCode"),
    ],
    [
      "an @@id list that cannot be read",
      pair("@@id(name)"),
      "Pair: @@id field list cannot be read",
    ],
    ["@@id only in a comment", pair("// @@id([aId, bId])"), noId("Pair")],
    [
      "a bad model after a good one",
      `${model("A", uuidId)}\n\n${model("Later", "name String")}`,
      noId("Later"),
    ],
  ])("reports %s", (_title, schema, problem) => {
    expect(idProblems(schema)).toEqual([problem]);
  });

  it.each<[title: string, schema: string]>([
    ["String uuid(4)", model("M", uuidId)],
    ["a composite of relation fields", pair("@@id([aId, bId])")],
    ["a named composite", pair('@@id([aId, bId], name: "x")')],
    ["a composite written as fields:", pair("@@id(fields: [aId, bId])")],
    [
      "// inside a string before the default",
      model("M", 'id String @id(map: "pk//x") @default(uuid(4))'),
    ],
  ])("accepts %s", (_title, schema) => {
    expect(idProblems(schema)).toEqual([]);
  });
});

describe("prisma/schema.prisma", () => {
  it("gives every model a UUID v4 id", () => {
    const schema = readFileSync(
      join(process.cwd(), "prisma", "schema.prisma"),
      "utf8",
    );
    expect(idProblems(schema)).toEqual([]);
  });
});
