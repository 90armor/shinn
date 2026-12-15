// Tests the repo's own rules in eslint.config.mjs: the import boundaries
// (docs/FEATURE_PATTERN.md › Layers), the JSX attribute rules (same section,
// validation) and the E2E sleep rule (› E2E). It lives under src/ because
// Vitest only includes src/**/*.test.ts and .claude/hooks/ (vitest.config.ts).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RULES = new Set([
  "no-restricted-imports",
  "@typescript-eslint/no-restricted-imports",
  "no-restricted-syntax",
  "no-restricted-properties",
]);

let eslint: ESLint;

beforeAll(async () => {
  eslint = new ESLint({ cwd: ROOT });
  // The first lint loads the parser and every plugin of the Next config.
  await eslint.lintText("", { filePath: path.join(ROOT, "src/lib/warmup.ts") });
}, 30_000);

/**
 * The errors from the repo's own rules (severity 2 only: a "warn" would not fail CI).
 * A parse error fails the row, so a "0" row can't pass on a file never linted.
 */
async function restricted(file: string, code: string) {
  const results = await eslint.lintText(code, {
    filePath: path.join(ROOT, file),
  });
  const messages = results.flatMap((result) => result.messages);
  expect(messages.filter((m) => m.fatal)).toEqual([]);
  return messages.filter((m) => m.severity === 2 && RULES.has(m.ruleId ?? ""));
}

type Row = [file: string, code: string, errors: number];

const LIB = "src/lib/x.ts";
const PAGE = "src/app/groups/[id]/page.tsx";
const ROUTE = "src/app/api/health/route.ts";
const ACTIONS = "src/features/group/actions.ts";
const SERVICE = "src/features/group/service.ts";
const SERVICE_TEST = "src/features/group/service.test.ts";
const FORM_STATE = "src/features/group/formState.ts";
const COMPONENT = "src/components/Card.tsx";

describe("eslint import boundaries", () => {
  describe("L1: src/lib is pure", () => {
    it.each<Row>([
      [LIB, `import { useRouter } from "next/navigation";`, 1],
      [LIB, `import { useState } from "react";`, 1],
      [LIB, `import { PrismaClient } from "@prisma/client";`, 1],
      [LIB, `import { Prisma } from "@/generated/prisma/client";`, 1],
      [LIB, `import { getDb } from "@/server/db";`, 1],
      [LIB, `import { groupSchema } from "@/features/group/schema";`, 1],
      [LIB, `import { Button } from "@/components/Button";`, 1],
      [LIB, `import RootLayout from "@/app/layout";`, 1],
      [LIB, `import { getDb } from "../server/db";`, 1],
      [LIB, `import { groupSchema } from "../features/group/schema";`, 1],
      [LIB, `import { z } from "zod";`, 0],
      [LIB, `import { parseAmount } from "./money";`, 0],
      [
        "src/lib/x.test.ts",
        `import { createTestDb } from "@/server/testDb";`,
        0,
      ],
    ])("%s: %s → %i", async (file, code, errors) => {
      expect(await restricted(file, code)).toHaveLength(errors);
    });
  });

  describe("L2: Prisma only in src/server and services", () => {
    const prisma = `import { Prisma } from "@/generated/prisma/client";`;
    it.each<Row>([
      [FORM_STATE, prisma, 1],
      ["src/app/page.tsx", prisma, 1],
      [COMPONENT, prisma, 1],
      [ACTIONS, `import { PrismaClient } from "@prisma/client";`, 1],
      [SERVICE, prisma, 0],
      ["src/server/db.ts", prisma, 0],
      [SERVICE_TEST, prisma, 0],
    ])("%s: %s → %i", async (file, code, errors) => {
      expect(await restricted(file, code)).toHaveLength(errors);
    });
  });

  describe("L3: getDb only in entry points and src/server", () => {
    const db = `import { getDb } from "@/server/db";`;
    it.each<Row>([
      [SERVICE, db, 1],
      [COMPONENT, db, 1],
      [FORM_STATE, db, 1],
      [SERVICE_TEST, db, 1],
      ["src/server/x.test.ts", db, 1],
      // Tests may use ../, so the relative spellings must be caught too.
      [SERVICE_TEST, `import { getDb } from "../../server/db";`, 1],
      ["src/server/x.test.ts", `import { getDb } from "./db";`, 1],
      [PAGE, db, 0],
      [ROUTE, db, 0],
      [ACTIONS, db, 0],
      ["src/server/testDb.ts", db, 0],
      ["src/server/testDb.ts", `import { createDbClient } from "./db";`, 0],
    ])("%s: %s → %i", async (file, code, errors) => {
      expect(await restricted(file, code)).toHaveLength(errors);
    });
  });

  describe("L4: recordActivity only in services", () => {
    const record = `import { recordActivity } from "@/features/activity/service";`;
    it.each<Row>([
      [ACTIONS, record, 1],
      [PAGE, record, 1],
      [
        "src/features/activity/actions.ts",
        `import { recordActivity } from "./service";`,
        1,
      ],
      ["src/features/expense/formState.ts", record, 1],
      ["src/server/x.ts", record, 1],
      [
        ACTIONS,
        `export { recordActivity } from "@/features/activity/service";`,
        1,
      ],
      [
        "src/features/expense/formState.ts",
        `import * as activity from "@/features/activity/service";`,
        1,
      ],
      [SERVICE, record, 0],
      [SERVICE_TEST, record, 0],
      [PAGE, `import { listActivity } from "@/features/activity/service";`, 0],
    ])("%s: %s → %i", async (file, code, errors) => {
      expect(await restricted(file, code)).toHaveLength(errors);
    });
  });

  describe("L5: components import a service only as a type", () => {
    const section = "src/features/activity/ActivitySection.tsx";
    it.each<Row>([
      [section, `import { listActivity } from "./service";`, 1],
      [
        "src/features/settlement/SettleForm.tsx",
        `import { listMembers } from "@/features/member/service";`,
        1,
      ],
      [COMPONENT, `import { getGroup } from "@/features/group/service";`, 1],
      [section, `import type { Activity } from "./service";`, 0],
      [section, `import { type Activity } from "./service";`, 0],
      [section, `import { type Activity, listActivity } from "./service";`, 1],
      [PAGE, `import { listActivity } from "@/features/activity/service";`, 0],
    ])("%s: %s → %i", async (file, code, errors) => {
      expect(await restricted(file, code)).toHaveLength(errors);
    });
  });

  describe("no ../ imports outside src/lib (tests exempt)", () => {
    it.each<Row>([
      [FORM_STATE, `import { memberNameSchema } from "../member/schema";`, 1],
      [SERVICE, `import { memberNameSchema } from "../member/schema";`, 1],
      [PAGE, `import RootLayout from "../../layout";`, 1],
      ["src/server/testDb.ts", `import { cx } from "../lib/cx";`, 1],
      [COMPONENT, `import { cx } from "../lib/cx";`, 1],
      [FORM_STATE, `import { groupSchema } from "./schema";`, 0],
      [SERVICE_TEST, `import { memberNameSchema } from "../member/schema";`, 0],
    ])("%s: %s → %i", async (file, code, errors) => {
      expect(await restricted(file, code)).toHaveLength(errors);
    });
  });

  // Each message says why and how to fix it; asserted on the whole list, so an
  // empty list fails as an assertion.
  it.each<[file: string, code: string, text: string]>([
    [LIB, `import { getDb } from "@/server/db";`, "src/lib is pure"],
    [
      FORM_STATE,
      `import { Prisma } from "@prisma/client";`,
      "move the query into the feature's service.ts",
    ],
    [SERVICE, `import { getDb } from "@/server/db";`, "createTestDb()"],
    [
      ACTIONS,
      `import { recordActivity } from "@/features/activity/service";`,
      "recordActivity",
    ],
    [
      COMPONENT,
      `import { getGroup } from "@/features/group/service";`,
      "import type",
    ],
    [FORM_STATE, `import { x } from "../member/schema";`, "@/ alias"],
  ])("message for %s: %s", async (file, code, text) => {
    const messages = await restricted(file, code);
    expect(messages.map((m) => m.message)).toEqual([
      expect.stringMatching(
        new RegExp(`^(?=[\\s\\S]*${escape(text)})(?=[\\s\\S]*Fix: )`),
      ),
    ]);
  });
});

const EXPENSE_FIELDS = "src/features/expense/ExpenseFields.tsx";
const E2E_SPEC = "e2e/x.spec.ts";

const jsx = (element: string) => `export const A = () => ${element};`;

describe("eslint JSX attribute rules", () => {
  it.each<Row>([
    [EXPENSE_FIELDS, jsx(`<input required />`), 1],
    [COMPONENT, jsx(`<Input required={true} />`), 1],
    [PAGE, jsx(`<select required />`), 1],
    [EXPENSE_FIELDS, jsx(`<input maxLength={40} />`), 1],
    [EXPENSE_FIELDS, jsx(`<input maxLength="40" />`), 1],
    [COMPONENT, jsx(`<input aria-required="true" />`), 0],
    [EXPENSE_FIELDS, jsx(`<Input maxLength={DESCRIPTION_MAX_LENGTH} />`), 0],
  ])("%s: %s → %i", async (file, code, errors) => {
    expect(await restricted(file, code)).toHaveLength(errors);
  });
});

describe("eslint E2E rules: no waitForTimeout", () => {
  it.each<Row>([
    [E2E_SPEC, `await page.waitForTimeout(500);`, 1],
    [E2E_SPEC, `await page["waitForTimeout"](500);`, 1],
    ["e2e/helpers.ts", `const { waitForTimeout } = page;`, 1],
    [E2E_SPEC, `await expect(locator).toBeVisible();`, 0],
  ])("%s: %s → %i", async (file, code, errors) => {
    expect(await restricted(file, code)).toHaveLength(errors);
  });
});

describe("eslint JSX and E2E rule messages", () => {
  it.each<[file: string, code: string, text: string]>([
    [EXPENSE_FIELDS, jsx(`<input required />`), "server's message"],
    [EXPENSE_FIELDS, jsx(`<input maxLength={40} />`), "src/lib/limits.ts"],
    [E2E_SPEC, `await page.waitForTimeout(500);`, "web-first"],
  ])("message for %s: %s", async (file, code, text) => {
    const messages = await restricted(file, code);
    expect(messages.map((m) => m.message)).toEqual([
      expect.stringMatching(
        new RegExp(`^(?=[\\s\\S]*${escape(text)})(?=[\\s\\S]*Fix: )`),
      ),
    ]);
  });
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
