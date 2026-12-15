// Runs the PostToolUse format hook the way Claude Code does: the hook JSON
// (code.claude.com/docs/en/hooks › PostToolUse input) on stdin, with
// CLAUDE_PROJECT_DIR set. The hook must always exit 0 with nothing on stderr;
// the file on disk shows whether Prettier ran. Its only output is the JSON that
// reports ESLint errors (the second describe).
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HOOK = fileURLToPath(new URL("./format.mjs", import.meta.url));
const REPO = fileURLToPath(new URL("../..", import.meta.url));

const UGLY = "const a = {b:1,c:'x'}\n";
const PRETTY = 'const a = { b: 1, c: "x" };\n';
const BROKEN = "const a = {\n";

// root: a fake project using the repo's Prettier (node_modules link, a junction
// on Windows) and config. bare: a project without node_modules. other: outside any root.
// sibling: `<root>-other`, which a plain startsWith(root) would treat as inside.
// plain: like root but with no ignore files either (root has no .git), so a
// walk up the folders stops only by reaching root itself, whichever marker
// file (.git now, .prettierignore before) the hook looks for.
// Only root and its nested checkout root/wt have an ESLint config.
const dirs = { root: "", bare: "", other: "", sibling: "", plain: "" };

beforeAll(() => {
  dirs.root = mkdtempSync(path.join(tmpdir(), "format-hook-"));
  dirs.bare = mkdtempSync(path.join(tmpdir(), "format-hook-bare-"));
  dirs.other = mkdtempSync(path.join(tmpdir(), "format-hook-other-"));
  dirs.plain = mkdtempSync(path.join(tmpdir(), "format-hook-plain-"));
  dirs.sibling = `${dirs.root}-other`;
  mkdirSync(dirs.sibling);
  // "junction": a directory symlink on Windows needs admin rights or Developer
  // Mode (EPERM); other platforms ignore the type.
  for (const root of [dirs.root, dirs.plain]) {
    symlinkSync(
      path.join(REPO, "node_modules"),
      path.join(root, "node_modules"),
      "junction",
    );
  }
  copyFileSync(
    path.join(REPO, ".prettierrc.json"),
    path.join(dirs.plain, ".prettierrc.json"),
  );
  for (const root of [dirs.root, dirs.bare]) {
    copyFileSync(
      path.join(REPO, ".prettierrc.json"),
      path.join(root, ".prettierrc.json"),
    );
    // `/anchored.ts` is root-anchored, like `/README.md` in the real file.
    writeFileSync(
      path.join(root, ".prettierignore"),
      "generated\n/anchored.ts\n",
    );
  }
  writeFileSync(path.join(dirs.root, ".gitignore"), "secret.ts\n");
  // A nested checkout (a git worktree under .claude/worktrees/ sits inside the
  // project dir) with its own ignore file: its anchored entries must apply.
  // A worktree's `.git` is a file pointing at the main repo.
  mkdirSync(path.join(dirs.root, "wt"));
  writeFileSync(path.join(dirs.root, "wt/.git"), "gitdir: elsewhere\n");
  writeFileSync(path.join(dirs.root, "wt/.prettierignore"), "/anchored.ts\n");
  // Configs with no imports. wt's rules differ from root's, so the report shows
  // which one ran; neither reports anything on UGLY but a warning.
  writeFileSync(
    path.join(dirs.root, "eslint.config.mjs"),
    `export default [
  {
    files: ["**/*.{ts,tsx,js,mjs,xyz}"],
    rules: { "no-var": "error", "no-unused-vars": "warn" },
  },
  { ignores: ["eslintignored/**"] },
];
`,
  );
  writeFileSync(
    path.join(dirs.root, "wt/eslint.config.mjs"),
    'export default [{ files: ["**/*.ts"], rules: { "no-console": "error" } }];\n',
  );
  // A dependency that ships its own .prettierignore: not a checkout, so root's
  // rules (and Prettier's node_modules skip) still apply.
  mkdirSync(path.join(dirs.root, "lib/node_modules/pkg"), { recursive: true });
  writeFileSync(
    path.join(dirs.root, "lib/node_modules/pkg/.prettierignore"),
    "none\n",
  );
});

afterAll(() => {
  // Drop the links first, so the recursive remove below never walks into the
  // repo's real node_modules (a guard for Node versions not measured:
  // docs/decisions/claude-hooks.md › Format hook test on Windows).
  for (const root of [dirs.root, dirs.plain]) {
    const link = path.join(root, "node_modules");
    if (root && existsSync(link)) unlinkSync(link);
  }
  for (const dir of Object.values(dirs)) {
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

// The hook runs with cwd = root, so a relative path would resolve inside it.
// root null = CLAUDE_PROJECT_DIR unset.
function runHook(stdin: string, root: string | null = dirs.root) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CLAUDE_PROJECT_DIR: root ?? "",
  };
  if (root === null) delete env.CLAUDE_PROJECT_DIR;
  const { status, stdout, stderr } = spawnSync(process.execPath, [HOOK], {
    input: stdin,
    encoding: "utf8",
    cwd: dirs.root,
    // A hook that never ends fails the row (status null) instead of blocking
    // Vitest, which cannot interrupt a synchronous spawn.
    timeout: 5000,
    env,
  });
  return { status, stdout, stderr };
}

type Row = {
  label: string;
  tool: "Edit" | "Write";
  // Where the file lives; `file` is joined to it (may contain "..").
  base: keyof typeof dirs;
  file: string;
  content: string;
  expected: string;
  root?: keyof typeof dirs;
  // relative: send file_path relative to root; noProjectDir: unset the env var;
  // trailingSlash: CLAUDE_PROJECT_DIR is `<root>/` (not normalized).
  mode?: "relative" | "noProjectDir" | "trailingSlash";
};

const ROWS: Row[] = [
  {
    label: "formats an edited .ts file in the repo",
    tool: "Edit",
    base: "root",
    file: "src/a.ts",
    content: UGLY,
    expected: PRETTY,
  },
  {
    label: "formats a written .ts file in the repo",
    tool: "Write",
    base: "root",
    file: "src/b.ts",
    content: UGLY,
    expected: PRETTY,
  },
  {
    label: "formats a path with glob characters ([id]) as a literal path",
    tool: "Edit",
    base: "root",
    file: "src/app/[id]/page.tsx",
    content: UGLY,
    expected: PRETTY,
  },
  {
    label: "skips a .prettierignore path",
    tool: "Edit",
    base: "root",
    file: "generated/c.ts",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "skips a .gitignore path",
    tool: "Edit",
    base: "root",
    file: "secret.ts",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "applies a nested checkout's own anchored .prettierignore",
    tool: "Edit",
    base: "root",
    file: "wt/anchored.ts",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "formats other files in a nested checkout",
    tool: "Edit",
    base: "root",
    file: "wt/src/h.ts",
    content: UGLY,
    expected: PRETTY,
  },
  {
    label: "skips node_modules even when a package has a .prettierignore",
    tool: "Edit",
    base: "root",
    file: "lib/node_modules/pkg/x.ts",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "formats when CLAUDE_PROJECT_DIR has a trailing slash",
    tool: "Edit",
    base: "plain",
    file: "src/slash.ts",
    content: UGLY,
    expected: PRETTY,
    root: "plain",
    mode: "trailingSlash",
  },
  {
    label: "skips a relative file_path",
    tool: "Edit",
    base: "root",
    file: "src/rel.ts",
    content: UGLY,
    expected: UGLY,
    mode: "relative",
  },
  {
    label: "skips everything when CLAUDE_PROJECT_DIR is unset",
    tool: "Edit",
    base: "root",
    file: "src/noenv.ts",
    content: UGLY,
    expected: UGLY,
    mode: "noProjectDir",
  },
  {
    label: "skips an unsupported file type",
    tool: "Edit",
    base: "root",
    file: "notes.xyz",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "leaves a file with a syntax error as written",
    tool: "Edit",
    base: "root",
    file: "src/broken.ts",
    content: BROKEN,
    expected: BROKEN,
  },
  {
    label: "skips a file outside the repo",
    tool: "Edit",
    base: "other",
    file: "d.ts",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "skips <root>-other (shares the root's string prefix)",
    tool: "Edit",
    base: "sibling",
    file: "e.ts",
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "skips <root>/../outside (traversal)",
    tool: "Edit",
    base: "root",
    file: "", // filled in below: ../<basename of other>/f.ts
    content: UGLY,
    expected: UGLY,
  },
  {
    label: "leaves the file as written when Prettier is not installed",
    tool: "Edit",
    base: "bare",
    file: "src/g.ts",
    content: UGLY,
    expected: UGLY,
    root: "bare",
  },
];

describe("format hook exits 0 with no output when there is no lint error", () => {
  it.each(ROWS.map((row) => [row.label, row] as const))("%s", (_, row) => {
    const rel = row.file || path.join("..", path.basename(dirs.other), "f.ts");
    // Unnormalized on purpose for the traversal row (`<root>/../…`).
    const file = `${dirs[row.base]}${path.sep}${rel}`;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, row.content);
    const filePath = row.mode === "relative" ? rel : file;
    const toolInput =
      row.tool === "Write"
        ? { file_path: filePath, content: row.content }
        : { file_path: filePath, old_string: "x", new_string: "x" };
    const { status, stdout, stderr } = runHook(
      JSON.stringify({
        hook_event_name: "PostToolUse",
        tool_name: row.tool,
        tool_input: toolInput,
        tool_response: { filePath: file },
        cwd: dirs.root,
      }),
      row.mode === "noProjectDir"
        ? null
        : row.mode === "trailingSlash"
          ? `${dirs[row.root ?? "root"]}${path.sep}`
          : dirs[row.root ?? "root"],
    );
    expect({ status, stdout, stderr }).toEqual({
      status: 0,
      stdout: "",
      stderr: "",
    });
    expect(readFileSync(file, "utf8")).toBe(row.expected);
  });

  it("exits 0 when its own input is not JSON", () => {
    expect(runHook("not json")).toEqual({ status: 0, stdout: "", stderr: "" });
  });

  it("exits 0 when tool_input has no file_path", () => {
    const stdin = JSON.stringify({ tool_name: "Edit", tool_input: {} });
    expect(runHook(stdin)).toEqual({ status: 0, stdout: "", stderr: "" });
  });
});

const VAR = "Unexpected var, use let or const instead. (no-var)";

const report = (file: string, ...lines: string[]) =>
  [
    `ESLint errors in ${file} (non-blocking; if a later edit fixes them, ignore this):`,
    ...lines,
  ].join("\n");

type LintRow = {
  label: string;
  file: string;
  content: string;
  expected: string;
  // The additionalContext sent to Claude; null = no output at all.
  context: string | null;
  root?: keyof typeof dirs;
};

const LINT_ROWS: LintRow[] = [
  {
    label: "reports an ESLint error as additionalContext",
    file: "lint/a.ts",
    content: "var a = 1;\n",
    expected: "var a = 1;\n",
    context: report("lint/a.ts", `1:1 ${VAR}`),
  },
  {
    label: "reports line numbers as they are after Prettier",
    file: "lint/b.ts",
    content: "var a=1;var b=2;\n",
    expected: "var a = 1;\nvar b = 2;\n",
    context: report("lint/b.ts", `1:1 ${VAR}`, `2:1 ${VAR}`),
  },
  {
    label: "says nothing about a warning",
    file: "lint/warn.ts",
    content: "const unused = 1;\n",
    expected: "const unused = 1;\n",
    context: null,
  },
  {
    label: "says nothing about a file ESLint ignores",
    file: "eslintignored/i.ts",
    content: "var a = 1;\n",
    expected: "var a = 1;\n",
    context: null,
  },
  {
    label: "lints only JS and TS files, whatever the config matches",
    file: "lint/v.xyz",
    content: "var a = 1;\n",
    expected: "var a = 1;\n",
    context: null,
  },
  {
    label: "uses a nested checkout's own config",
    file: "wt/src/n.ts",
    content: "var x = 1;\nconsole.log(x);\n",
    expected: "var x = 1;\nconsole.log(x);\n",
    context: report(
      "wt/src/n.ts",
      "2:1 Unexpected console statement. (no-console)",
    ),
  },
  {
    label: "lints a path with glob characters ([id])",
    file: "src/app/[id]/lint.tsx",
    content: "var a = 1;\n",
    expected: "var a = 1;\n",
    context: report("src/app/[id]/lint.tsx", `1:1 ${VAR}`),
  },
  {
    label: "lists 10 errors and counts the rest",
    file: "lint/many.ts",
    content: Array.from({ length: 12 }, (_, i) => `var a${i} = 1;\n`).join(""),
    expected: Array.from({ length: 12 }, (_, i) => `var a${i} = 1;\n`).join(""),
    context: report(
      "lint/many.ts",
      ...Array.from({ length: 10 }, (_, i) => `${i + 1}:1 ${VAR}`),
      "+2 more",
    ),
  },
  {
    label: "lints a plain JavaScript (.mjs) file too",
    file: "lint/m.mjs",
    content: "var a = 1;\n",
    expected: "var a = 1;\n",
    context: report("lint/m.mjs", `1:1 ${VAR}`),
  },
  {
    label: "formats and says nothing without an ESLint config",
    file: "lint/nocfg.ts",
    content: "var a=1;\n",
    expected: "var a = 1;\n",
    context: null,
    root: "plain",
  },
  {
    label: "lints a file whose name starts with a dash",
    file: "-x.ts",
    content: "var a = 1;\n",
    expected: "var a = 1;\n",
    context: report("-x.ts", `1:1 ${VAR}`),
  },
];

describe("format hook reports ESLint errors", () => {
  it.each(LINT_ROWS.map((row) => [row.label, row] as const))("%s", (_, row) => {
    const root = dirs[row.root ?? "root"];
    const file = path.join(root, row.file);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, row.content);
    const { status, stdout, stderr } = runHook(
      JSON.stringify({
        hook_event_name: "PostToolUse",
        tool_name: "Write",
        tool_input: { file_path: file, content: row.content },
      }),
      root,
    );
    expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
    expect(stdout === "" ? null : JSON.parse(stdout)).toEqual(
      row.context === null
        ? null
        : {
            hookSpecificOutput: {
              hookEventName: "PostToolUse",
              additionalContext: row.context,
            },
          },
    );
    expect(readFileSync(file, "utf8")).toBe(row.expected);
  });
});
