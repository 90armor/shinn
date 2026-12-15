// @ts-check
// PostToolUse auto-format and lint: after Edit/Write, run the project's Prettier
// on that one file, then ESLint if it is a JS or TS file. A convenience only;
// CI's format:check and lint are the gates. It fails open: it always exits 0, so
// it never blocks the agent. ESLint errors (not warnings, not parse errors, never
// fixed) are sent to the agent as additionalContext; anything else, a failure
// included, gives no output. Prettier and ESLint themselves skip ignored files.
// Why and what it misses: docs/decisions.md › Format hook.
// Tests: format.test.ts next to this file.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const LINTED = /\.[cm]?[jt]sx?$/;
const MAX_ERRORS = 10;

/**
 * The report for the agent, or null when there is nothing to say.
 * @param {string} root
 * @param {string} cwd
 * @param {string} abs
 */
function lint(root, cwd, abs) {
  // Decided from stdout: ESLint exits 1 when it finds errors.
  const { stdout } = spawnSync(
    process.execPath,
    [
      path.join(root, "node_modules/eslint/bin/eslint.js"),
      "--quiet",
      "--no-warn-ignored",
      "--format=json",
      "--",
      path.relative(cwd, abs),
    ],
    {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 8000,
      // The JSON carries the file's whole source.
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  // Throws on empty or broken output (no ESLint, no config, timeout).
  /** @type {{ messages: { fatal?: boolean, line: number, column: number, message: string, ruleId: string | null }[] }[]} */
  const results = JSON.parse(stdout);
  // A parse error is most often a half-done edit: stay silent.
  const errors = results
    .flatMap((result) => result.messages)
    .filter((message) => !message.fatal);
  if (errors.length === 0) return null;
  const file = path.relative(root, abs).split(path.sep).join("/");
  const lines = errors
    .slice(0, MAX_ERRORS)
    .map((e) => `${e.line}:${e.column} ${e.message} (${e.ruleId})`);
  if (errors.length > MAX_ERRORS) {
    lines.push(`+${errors.length - MAX_ERRORS} more`);
  }
  return [
    `ESLint errors in ${file} (non-blocking; if a later edit fixes them, ignore this):`,
    ...lines,
  ].join("\n");
}

try {
  const env = process.env.CLAUDE_PROJECT_DIR;
  const file = JSON.parse(readFileSync(0, "utf8"))?.tool_input?.file_path;
  if (env && typeof file === "string" && path.isAbsolute(file)) {
    // Normalized (no trailing "/", "." or "//"), so the folder walk below
    // always reaches root exactly.
    const root = path.resolve(env);
    const rel = path.relative(root, path.resolve(file));
    const inside =
      rel !== "" &&
      rel !== ".." &&
      !rel.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(rel);
    if (inside) {
      const abs = path.join(root, rel);
      const prettier = path.join(
        root,
        "node_modules/prettier/bin/prettier.cjs",
      );
      // cwd = the checkout the file is in: the nearest folder up to root with a
      // .git (a worktree under .claude/worktrees/ has a .git file), so Prettier
      // reads that checkout's ./.gitignore and ./.prettierignore like
      // format:check there. A failed run (syntax error, missing Prettier,
      // timeout) leaves the file as the tool wrote it.
      let cwd = path.dirname(abs);
      while (cwd !== root && !existsSync(path.join(cwd, ".git"))) {
        cwd = path.dirname(cwd);
      }
      spawnSync(
        process.execPath,
        [
          prettier,
          "--write",
          "--ignore-unknown",
          "--no-error-on-unmatched-pattern",
          "--log-level=silent",
          "--",
          path.relative(cwd, abs),
        ],
        { cwd, stdio: "ignore", timeout: 8000 },
      );
      // After Prettier, so the line numbers match the file on disk.
      const context = LINTED.test(abs) ? lint(root, cwd, abs) : null;
      if (context !== null) {
        process.stdout.write(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PostToolUse",
              additionalContext: context,
            },
          }),
        );
      }
    }
  }
} catch {
  // Fail open on purpose (unlike guard.mjs): bad input never blocks an edit.
}
// Not process.exit(): that can cut off a report still being written to a pipe.
process.exitCode = 0;
