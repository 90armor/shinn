import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettierConfig from "eslint-config-prettier";

// Import boundaries (docs/FEATURE_PATTERN.md › Layers, Import boundaries;
// tested in src/eslintRules.test.ts). In flat config a later block's options
// for the same rule replace an earlier block's, so each kind of file gets
// exactly one `no-restricted-imports` block below, and the blocks never overlap.
// The tests block comes after the others, so test files get only its options.

/** L1: src/lib is pure (src/lib/README.md). */
const LIB_PURE = {
  patterns: [
    {
      regex:
        "^(next|react|react-dom)(/|$)|^@prisma/|^@/(generated|server|features|components|app)(/|$)|^\\.\\./",
      message:
        "src/lib is pure shared code: no Next.js, React, Prisma or app folders (src/lib/README.md). Fix: keep the code that needs this import in its feature or src/server, and pass plain values into src/lib.",
    },
  ],
};

/** L2: Prisma is reached only through a service. */
const NO_PRISMA = {
  patterns: [
    {
      regex: "^@prisma/|^@/generated/prisma(/|$)",
      message:
        "Prisma is used only in src/server and src/features/*/service.ts (docs/FEATURE_PATTERN.md › Layers). Fix: move the query into the feature's service.ts and call that.",
    },
  ],
};

/**
 * L3: getDb() comes only from an entry point (page, route, action). Matches
 * `@/server/db`, `../…/server/db` and `./db` (src/server tests), because tests
 * may use `../`.
 */
const NO_GET_DB = {
  patterns: [
    {
      regex: "(^|/)server/db$|^\\./db$",
      message:
        "Only entry points (page.tsx, route.ts, actions.ts) import getDb() and pass it to a service (docs/FEATURE_PATTERN.md › Layers). Fix: take `db: PrismaClient` as a parameter; in a test use createTestDb().",
    },
  ],
};

/** L4: recordActivity runs only inside another service's transaction. */
const recordActivityMessage =
  "recordActivity is called only by another service, inside its transaction (docs/FEATURE_PATTERN.md › Layers). Fix: call the service that makes the change; it records the activity.";
const NO_RECORD_ACTIVITY = {
  paths: ["@/features/activity/service", "./service"].map((name) => ({
    name,
    importNames: ["recordActivity"],
    message: recordActivityMessage,
  })),
};

/** Cross-folder imports use the `@/` alias, so the rules above can see them. */
const NO_PARENT_PATH = {
  patterns: [
    {
      regex: "^\\.\\./",
      message:
        "Imports across folders use the @/ alias, so the import boundaries can see them (docs/decisions/tooling.md › Project layout and lint). Fix: write `@/…` instead of `../`.",
    },
  ],
};

/** One `no-restricted-imports` setting from several rule groups above. */
function restrictImports(...groups) {
  return [
    "error",
    {
      paths: groups.flatMap((group) => group.paths ?? []),
      patterns: groups.flatMap((group) => group.patterns ?? []),
    },
  ];
}

const TESTS = "src/**/*.test.ts";
const LIB = "src/lib/**/*.{ts,tsx}";
const SERVER = "src/server/**/*.{ts,tsx}";
const SERVICES = "src/features/*/service.ts";
const ENTRY_POINTS = [
  "src/app/**/page.tsx",
  "src/app/**/route.ts",
  "src/features/*/actions.ts",
];

const importBoundaries = [
  {
    name: "shinn/imports/lib",
    files: [LIB],
    ignores: [TESTS],
    rules: { "no-restricted-imports": restrictImports(LIB_PURE) },
  },
  {
    name: "shinn/imports/server",
    files: [SERVER],
    ignores: [TESTS],
    rules: {
      "no-restricted-imports": restrictImports(
        NO_RECORD_ACTIVITY,
        NO_PARENT_PATH,
      ),
    },
  },
  {
    name: "shinn/imports/services",
    files: [SERVICES],
    rules: {
      "no-restricted-imports": restrictImports(NO_GET_DB, NO_PARENT_PATH),
    },
  },
  {
    name: "shinn/imports/entry-points",
    files: ENTRY_POINTS,
    rules: {
      "no-restricted-imports": restrictImports(
        NO_PRISMA,
        NO_RECORD_ACTIVITY,
        NO_PARENT_PATH,
      ),
    },
  },
  {
    name: "shinn/imports/rest",
    files: ["src/**/*.{ts,tsx}"],
    ignores: [LIB, SERVER, SERVICES, ...ENTRY_POINTS, TESTS],
    rules: {
      "no-restricted-imports": restrictImports(
        NO_PRISMA,
        NO_GET_DB,
        NO_RECORD_ACTIVITY,
        NO_PARENT_PATH,
      ),
    },
  },
  {
    name: "shinn/imports/tests",
    files: [TESTS],
    rules: { "no-restricted-imports": restrictImports(NO_GET_DB) },
  },
  {
    // L5: a component imports a service only as a type. A separate rule name,
    // so it does not replace the blocks above.
    name: "shinn/imports/components",
    files: ["src/**/*.tsx"],
    ignores: ["src/app/**/page.tsx"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "(^|/)service$",
              allowTypeImports: true,
              message:
                "A component must not pull a service (server code, Prisma) into its bundle (docs/FEATURE_PATTERN.md › Layers). Fix: use `import type`, or move a shared constant to a pure file such as activityView.ts.",
            },
          ],
        },
      ],
    },
  },
];

// JSX and E2E rules (tested in src/eslintRules.test.ts). Each rule name below
// has exactly one block; a later block with the same rule on overlapping files
// would replace its options, so add to these lists instead.
const maxLengthMessage =
  "A literal maxLength drifts from the server's limit (docs/FEATURE_PATTERN.md › Layers). Fix: use the constant from src/lib/limits.ts; name inputs set no maxLength.";

const jsxAndE2eRules = [
  {
    name: "shinn/jsx-attributes",
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='required']",
          message:
            "No HTML `required`: the browser's popup would hide the server's message (docs/FEATURE_PATTERN.md › Layers). Fix: remove it; the service validates and the form shows the error.",
        },
        {
          selector: "JSXAttribute[name.name='maxLength'] > Literal",
          message: maxLengthMessage,
        },
        {
          selector:
            "JSXAttribute[name.name='maxLength'] > JSXExpressionContainer > Literal",
          message: maxLengthMessage,
        },
      ],
    },
  },
  {
    name: "shinn/e2e-no-sleep",
    files: ["e2e/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          property: "waitForTimeout",
          message:
            "No fixed sleeps: they are flaky or slow (docs/FEATURE_PATTERN.md › E2E). Fix: use an auto-waiting action or a web-first expect.",
        },
      ],
    },
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Prisma client — not meant to be linted:
    "src/generated/**",
    // Playwright output (the HTML report ships .js assets):
    "playwright-report/**",
    "test-results/**",
  ]),
  ...importBoundaries,
  ...jsxAndE2eRules,
  prettierConfig,
]);

export default eslintConfig;
