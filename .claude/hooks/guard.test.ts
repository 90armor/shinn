// Runs the PreToolUse guard the way Claude Code does: the hook JSON from the
// docs (code.claude.com/docs/en/hooks › Common input fields) on stdin, then
// the exit code decides. 2 = blocked (stderr is the reason), 0 = no decision.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HOOK = fileURLToPath(new URL("./guard.mjs", import.meta.url));

// Throwaway checkouts side by side in one temp folder: a repo on main, a repo
// on feat/x, and "wt", a git worktree of the main repo on its own branch. Rows
// that depend on the current branch name the checkout they run in (and reach
// the others as ../main or ../wt); every other row runs in "feat". The folder
// is also the hook's HOME, so ~/main is the repo on main.
type Repo = "main" | "feat" | "wt";
const repos: Record<Repo, string> = { main: "", feat: "", wt: "" };
let base = "";

function git(dir: string, ...args: string[]) {
  execFileSync(
    "git",
    [
      "-C",
      dir,
      "-c",
      "user.name=guard-test",
      "-c",
      "user.email=guard-test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { stdio: "ignore" },
  );
}

function makeRepo(branch: "main" | "feat"): string {
  const dir = path.join(base, branch);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  writeFileSync(path.join(dir, "a.txt"), "a\n");
  git(dir, "add", "a.txt");
  git(dir, "commit", "-q", "-m", "init");
  git(dir, "branch", "feat/x");
  // A branch that exists only on the remote, for `git checkout <name>` DWIM.
  // The remote URL is never contacted.
  git(dir, "remote", "add", "origin", "https://example.invalid/repo.git");
  git(dir, "update-ref", "refs/remotes/origin/feat/remote-only", "HEAD");
  if (branch === "feat") git(dir, "switch", "-q", "feat/x");
  return dir;
}

beforeAll(() => {
  base = mkdtempSync(path.join(tmpdir(), "guard-hook-"));
  repos.main = makeRepo("main");
  repos.feat = makeRepo("feat");
  repos.wt = path.join(base, "wt");
  git(repos.main, "worktree", "add", "-q", "-b", "wt/feat", repos.wt);
});

afterAll(() => {
  if (base) rmSync(base, { recursive: true, force: true });
});

type Row = {
  label: string;
  tool: string;
  toolInput: Record<string, unknown>;
  repo: Repo;
};

const bash = (command: string, repo: Repo = "feat"): Row => ({
  label: `Bash[${repo}] ${JSON.stringify(command)}`,
  tool: "Bash",
  toolInput: { command, description: "test" },
  repo,
});

const tool = (name: string, toolInput: Record<string, unknown>): Row => ({
  label: `${name} ${JSON.stringify(toolInput)}`,
  tool: name,
  toolInput,
  repo: "feat",
});

function runHook(stdin: string, env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [HOOK], {
    input: stdin,
    env: { ...process.env, CDPATH: "", HOME: base, ...env },
    encoding: "utf8",
    timeout: 10_000,
  });
  return { status: result.status, stderr: result.stderr };
}

function run(row: Row, env?: Record<string, string>) {
  return runHook(
    JSON.stringify({
      session_id: "guard-test",
      transcript_path: "/tmp/guard-test.jsonl",
      cwd: repos[row.repo],
      permission_mode: "default",
      hook_event_name: "PreToolUse",
      tool_name: row.tool,
      tool_input: row.toolInput,
      tool_use_id: "toolu_guard_test",
    }),
    env,
  );
}

const SHA = "0123456789abcdef0123456789abcdef01234567";

const BLOCK: Row[] = [
  // rm -rf, any flag form, wrapped or chained
  bash("rm -rf build"),
  bash("rm -fr build"),
  bash("rm -r -f build"),
  bash("rm --recursive --force build"),
  bash("rm -Rf b"),
  bash("rm -rfv b"),
  bash("\\rm -rf b"),
  bash("/bin/rm -rf b"),
  bash("command rm -rf b"),
  bash("sudo rm -rf b"),
  bash("env FOO=1 rm -rf b"),
  bash("FOO=1 rm -rf b"),
  bash("timeout 5 rm -rf b"),
  bash("ls && rm -rf b"),
  bash("true; rm -rf b"),
  bash("(rm -rf b)"),
  bash("echo $(rm -rf b)"),
  bash("echo `rm -rf b`"),
  bash('bash -c "rm -rf b"'),
  bash("sh -c 'cd /tmp && rm -rf b'"),
  bash('eval "rm -rf b"'),
  bash("find . -name y -exec rm -rf {} +"),
  bash("ls | xargs rm -rf"),
  bash("if true; then rm -rf b; fi"),
  bash("bash <<'EOF'\nrm -rf b\nEOF"),
  bash("rm -r --forc b"),
  bash("rm --rec -f b"),
  bash("bash -c -x 'rm -rf b'"),
  bash("bash -c -- 'rm -rf b'"),
  bash("function f { rm -rf b; }; f"),
  bash("env -S'rm -rf b'"),
  bash("env --split-string='rm -rf b'"),

  // force push, and any push that lands on main
  bash("git push --force"),
  bash("git push -f origin feat/x"),
  bash("git push -uf origin feat/x"),
  bash("git push --force-with-lease origin feat/x"),
  bash("git push --force-with-lease=feat/x origin feat/x"),
  bash("git push origin +feat/x"),
  bash("git push origin main"),
  bash("git push upstream main"),
  bash("git push origin HEAD:main"),
  bash("git push origin feat/x:refs/heads/main"),
  bash("git push origin :main"),
  bash("git push origin --delete main"),
  bash("git push --all"),
  bash("git push --mirror"),
  bash("git -C . push origin main"),
  bash("git push", "main"),
  bash("git push origin", "main"),
  bash("git push -u origin HEAD", "main"),
  bash("git push origin @", "main"),
  // git accepts any unambiguous prefix of a long option
  bash("git push --force-w origin feat/x"),
  bash("git push --mirr"),
  bash("git --config-env foo=BAR push --force"),

  // commit or merge while on main
  bash('git commit -m "fix: x"', "main"),
  bash("git commit --amend --no-edit", "main"),
  bash("git merge feat/x", "main"),

  // the folder the command runs in is on main, whatever the session folder is
  bash("cd ../main && git commit -m x"),
  bash("cd ../main && git commit -m x", "wt"),
  bash("cd ../main && git add . && git merge wt/feat", "wt"),
  bash("cd ../main && git push", "wt"),
  bash("cd ../main && bash -c 'git commit -m x'", "wt"),
  bash("git -C ../main commit -m x", "wt"),
  bash("cd ../wt && git -C ../main commit -m x", "main"),
  bash("cd ../wt && cd ../main && git commit -m x", "main"),
  bash("git status && cd ../main && git commit -m x", "wt"),
  bash("cd ../wt && git status && cd ../main && git commit -m x", "wt"),
  // without && the cd may have failed, so both folders are checked
  bash("cd ../wt; git commit -m x", "main"),
  bash("cd ../missing; git commit -m x", "main"),
  bash("cd ../wt\ngit commit -m x", "main"),
  bash("cd ../wt || git commit -m x", "main"),
  bash("cd ../wt | git commit -m x", "main"),
  bash("cd ../wt && true; git commit -m x", "main"),
  bash("cd ../wt && git add .\ngit commit -m x", "main"),
  bash("git status && cd ../wt && git commit -m x", "main"),
  bash("cd ../wt && sleep 1 & git commit -m x", "main"),
  bash("cd ../wt && (true); git commit -m x", "main"),
  bash("(cd ../wt && true) && git commit -m x", "main"),
  bash("echo $(cd ../wt) && git commit -m x", "main"),
  bash("cd ../main; git commit -m x", "wt"),
  // a folder the guard cannot resolve leaves the session folder to be checked
  bash("git -C ~/main commit -m x", "wt"),
  bash("cd ~/main && git commit -m x", "wt"),
  bash('git -C "$PWD" commit -m x', "main"),
  bash('cd "$PWD" && git commit -m x', "main"),
  bash("git -C ../missing commit -m x", "main"),

  // a later move the guard cannot follow brings the session folder back
  bash("cd ../wt && npm test && cd - && git commit -m x", "main"),
  bash("cd ../wt && cd - && git push", "main"),
  bash('cd ../wt && cd "$OLDPWD" && git commit -m x', "main"),
  bash("cd ../wt && cd && git commit -m x", "main"),
  bash("cd ../wt && cd . main && git commit -m x", "main"),
  bash("cd ../wt && popd && git commit -m x", "main"),
  bash("cd ../wt && eval 'cd ../main' && git commit -m x", "main"),
  bash("cd ../wt && source back.sh && git commit -m x", "main"),
  bash("cd ../wt && . ./back.sh && git commit -m x", "main"),
  bash("cd ../wt && bash -c 'cd - && git commit -m x'", "main"),
  bash('cd ../wt && git -C "$OLDPWD" commit -m x', "main"),
  bash("cd ../wt && GIT_DIR=../main/.git git commit -m x", "main"),
  bash("cd ../wt && export GIT_DIR=../main/.git && git commit -m x", "main"),
  bash("cd ../wt && git --git-dir=../main/.git commit -m x", "main"),
  bash("cd ../wt && git --work-tree ../main commit -m x", "main"),
  bash("cd ../wt && env -C ../main git commit -m x", "main"),
  bash("cd ../wt && sudo -D ../main git commit -m x", "main"),
  bash("cd ../wt && find ../main/a.txt -execdir git commit -m x \\;", "main"),
  bash("cd ../wt && find ../main/a.txt -okdir git commit -m x \\;", "main"),
  bash("cd ../wt && CDPATH=../main cd . && git commit -m x", "main"),
  // ".." must not cancel out a part the guard cannot expand
  bash(
    'cd ../wt && cd "$(git rev-parse --git-common-dir)/.." && git commit -m x',
    "main",
  ),
  bash('cd ../wt && git -C "$REPO/.." commit -m x', "main"),
  bash("cd ../wt && cd `pwd`/.. && git commit -m x", "main"),
  bash("cd ../wt && cd ~-/.. && git commit -m x", "main"),
  bash("cd ../wt && cd ../m*/.. && git commit -m x", "main"),
  bash("pushd ../main && git commit -m x", "wt"),

  // gh pr merge in any form but the allowed one (checked before GitHub is
  // asked, so these never run gh), and merging through gh api
  bash("gh pr merge 41 --squash"),
  bash("gh pr merge"),
  bash("gh pr merge -R 90armor/shinn 41 --auto --squash"),
  bash(`gh pr merge 41 --squash --match-head-commit ${SHA} --admin`),
  bash(`gh pr merge 41 --squash --match-head-commit ${SHA} --auto`),
  bash(`gh pr merge 41 --merge --match-head-commit ${SHA}`),
  bash(`gh pr merge 41 --rebase --match-head-commit ${SHA}`),
  bash(`gh pr merge --squash --match-head-commit ${SHA}`),
  bash(`gh pr merge feat/x --squash --match-head-commit ${SHA}`),
  bash("gh pr merge 41 --squash --match-head-commit abc123"),
  bash(`gh pr merge 41 --squash --match-head-commit ${SHA} -R 90armor/shinn`),
  bash(`gh pr -R 90armor/shinn merge 41 --squash --match-head-commit ${SHA}`),
  bash(`gh pr merge 41 42 --squash --match-head-commit ${SHA}`),
  bash(`GH_REPO=x/y gh pr merge 41 --squash --match-head-commit ${SHA}`),
  bash(`env GH_HOST=x gh pr merge 41 --squash --match-head-commit ${SHA}`),
  bash(`cd ../main; gh pr merge 41 --squash --match-head-commit ${SHA}`),
  bash("gh api -X PUT repos/90armor/shinn/pulls/41/merge"),
  bash(
    "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'",
  ),
  bash(
    "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {}) { clientMutationId } }'",
  ),

  // throwing away tracked or untracked work
  bash("git reset --hard"),
  bash("git reset --hard HEAD~1"),
  bash("git checkout -- a.txt"),
  bash("git checkout ."),
  bash("git checkout a.txt"),
  bash("git checkout main -- a.txt"),
  bash("git checkout -f feat/x"),
  bash("git switch -f main"),
  bash("git switch --discard-changes main"),
  bash("git restore a.txt"),
  bash("git restore --worktree a.txt"),
  bash("git restore -SW a.txt"),
  bash("git restore --staged --worktree a.txt"),
  bash("git clean -fd"),
  bash("git clean -xdf"),
  bash("git clean --force"),
  bash("git rm -rf src"),
  bash("git reset --har HEAD~1"),
  bash("git clean --forc -d"),
  bash("git switch --discard main"),
  bash("git rm -r --forc src"),
  bash("git restore --staged --work a.txt"),
  bash("git checkout --pathspec-from-file=list.txt"),

  // .env through the file tools
  tool("Read", { file_path: "/r/.env" }),
  tool("Read", { file_path: "/r/.env.local" }),
  tool("Read", { file_path: "/r/.env.development.local" }),
  tool("Read", { file_path: "/r/sub/.env" }),
  tool("Read", { file_path: "/r/.env.staging" }),
  tool("Grep", { pattern: "KEY", path: "/r/.env" }),
  tool("Grep", { pattern: "KEY", glob: ".env*" }),
  // A Grep glob overrides .gitignore: measured, glob "*" searched a
  // gitignored .env while no glob skipped it (docs/decisions.md › Guard hook).
  tool("Grep", { pattern: "KEY", glob: "*" }),
  tool("Grep", { pattern: "KEY", glob: "**/*" }),
  tool("Grep", { pattern: "KEY", glob: "*.env" }),
  tool("Grep", { pattern: "KEY", glob: "*.development" }),
  tool("Glob", { pattern: "**/.env*" }),
  tool("Glob", { pattern: ".env.local" }),

  // .env through Bash
  bash("cat .env"),
  bash("head -5 .env.local"),
  bash("less .env"),
  bash("source .env"),
  bash(". ./.env"),
  bash("cp .env /tmp/x"),
  bash("cat < .env"),
  bash("cat<.env"),
  bash("cat .en''v"),
  bash("cat .env*"),
  bash("cat .e*"),
  bash("cat .*nt"),
  bash("cat {.env,x}"),
  bash("grep KEY .env"),
  bash("awk 1 .env"),
  bash("bash -c 'cat .env'"),
  bash(`node -e "require('fs').readFileSync('.env','utf8')"`),
  bash(`python3 -c "print(open('.env').read())"`),
  bash(
    "node <<'EOF'\nconsole.log(require('fs').readFileSync('.env', 'utf8'))\nEOF",
  ),
  bash("docker compose --env-file .env up"),
  tool("Monitor", {
    command: "tail -f .env",
    description: "test",
    timeout_ms: 1000,
  }),
];

const ALLOW: Row[] = [
  tool("Read", { file_path: "/r/.env.example" }),
  tool("Read", { file_path: "/r/src/lib/env.ts" }),
  tool("Grep", { pattern: "\\.env", path: "/r/src" }),
  tool("Grep", { pattern: "KEY", glob: "*.ts" }),
  tool("Grep", { pattern: "KEY", glob: "src/**/*.{ts,tsx}" }),
  // Glob returns names only, never contents.
  tool("Glob", { pattern: "*" }),
  tool("Glob", { pattern: "**/*.ts" }),
  tool("Glob", { pattern: ".env.example" }),

  bash("cat .env.example"),
  bash("cat src/lib/env.ts"),
  bash(`node -e "console.log(process.env.HOME)"`),
  bash("rm -r somedir"),
  bash("rm -f file"),
  bash("rm file"),
  bash("rmdir d"),
  // A shell `*` skips dotfiles; only the Grep tool's glob is strict.
  bash("echo a=*"),

  // the dangerous text is only data
  bash('git commit -m "chore: never run rm -rf"'),
  bash('echo "git push --force"'),
  bash(
    "git commit -m \"$(cat <<'EOF'\nchore: block rm -rf, git push --force and .env reads\n\nDon't merge with gh pr merge.\nEOF\n)\"",
  ),
  bash("git log --grep=force"),

  bash("git push origin feat/x"),
  bash("git push -u origin feat/x"),
  bash("git push origin main:feat/y"),
  bash("git push --follow-tags origin feat/x"),
  bash("git push --force-if-includes origin feat/x"),
  bash("bash -c 'echo hi' -x"),
  bash("git push", "feat"),
  bash("git push origin HEAD", "feat"),

  bash('git commit -m "feat: x"', "feat"),
  bash("git merge main", "feat"),

  // main folder, but the command runs in the worktree
  bash("git -C ../wt commit -m x", "main"),
  bash("git -C ~/wt commit -m x", "main"),
  bash("cd ../wt && git commit -m x", "main"),
  bash("cd ~/wt && git commit -m x", "main"),
  bash("cd ../wt && git add . && git commit -m x", "main"),
  bash("cd ../wt &&\ngit commit -m x", "main"),
  bash("cd ../wt && git merge main", "main"),
  bash("cd ../wt && cd . && git commit -m x", "main"),
  bash("cd ../wt && bash -c 'cd . && git commit -m x'", "main"),
  bash("cd ../wt && git push", "main"),
  bash("cd ../wt && bash -c 'git commit -m x'", "main"),
  bash("cd ../wt && (git add .) && git commit -m x", "main"),
  bash("cd ../wt && git commit -m \"$(cat <<'EOF'\nfix: x\nEOF\n)\"", "main"),

  bash("gh pr view 41"),
  bash('gh pr create --title "chore: x" --body "y"'),
  bash("gh pr checks 41"),

  bash("git checkout -b feat/y"),
  bash("git checkout feat/x"),
  bash("git checkout main"),
  bash("git checkout feat/remote-only"),
  bash("git checkout -"),
  bash("git switch feat/x"),
  bash("git switch -c feat/y"),
  bash("git restore --staged a.txt"),
  bash("git restore -S a.txt"),
  bash("git reset HEAD a.txt"),
  bash("git reset --soft HEAD~1"),
  bash("git clean -n"),
  bash("git status"),
  bash("npm run test"),
  tool("Monitor", {
    command: "tail -f dev.log",
    description: "test",
    timeout_ms: 1000,
  }),
  tool("Edit", { file_path: "/r/.env", old_string: "a", new_string: "b" }),
];

describe("guard hook blocks with exit 2 and a reason on stderr", () => {
  it.each(BLOCK.map((row) => [row.label, row] as const))("%s", (_, row) => {
    const { status, stderr } = run(row);
    expect(status).toBe(2);
    expect(stderr).toMatch(/^Blocked by \.claude\/hooks\/guard\.mjs: /);
  });
});

describe("guard hook allows with exit 0 and no output", () => {
  it.each(ALLOW.map((row) => [row.label, row] as const))("%s", (_, row) => {
    const { status, stderr } = run(row);
    expect(stderr).toBe("");
    expect(status).toBe(0);
  });
});

// With CDPATH set, `cd wt` may go somewhere else than ./wt.
describe("guard hook and CDPATH", () => {
  it("does not trust a bare folder name", () => {
    git(repos.main, "worktree", "add", "-q", "-b", "wt/in", "in");
    const nested = bash("cd in && git commit -m x", "main");

    expect(run(nested).status).toBe(0);
    expect(run(nested, { CDPATH: base }).status).toBe(2);
  });
});

describe("guard hook fails closed", () => {
  it("blocks a command it cannot parse", () => {
    const { status, stderr } = run(bash('echo "unterminated'));
    expect(status).toBe(2);
    expect(stderr).toContain("could not parse");
  });

  it("blocks when its own input is not JSON", () => {
    const { status, stderr } = runHook("not json");
    expect(status).toBe(2);
    expect(stderr).toContain("the guard itself failed");
  });
});

// The allowed merge form asks GitHub about the PR. A stub `gh` first on PATH
// answers instead: `gh pr view` prints GH_STUB_PR, `gh api` prints this
// repo's CODEOWNERS, and GH_STUB_FAIL=1 makes every call fail.
describe("guard hook and the allowed gh pr merge", () => {
  const MERGE = `gh pr merge 41 --squash --match-head-commit ${SHA} --delete-branch`;
  const CODEOWNERS = fileURLToPath(
    new URL("../../.github/CODEOWNERS", import.meta.url),
  );
  let bin = "";
  let prFile = "";

  beforeAll(() => {
    bin = path.join(base, "bin");
    mkdirSync(bin);
    prFile = path.join(base, "pr.json");
    writeFileSync(
      path.join(bin, "gh"),
      [
        "#!/bin/sh",
        '[ -n "$GH_STUB_FAIL" ] && exit 1',
        'case "$1 $2" in',
        '  "pr view") cat "$GH_STUB_PR" ;;',
        '  api*) cat "$GH_STUB_CODEOWNERS" ;;',
        "  *) exit 1 ;;",
        "esac",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
  });

  const check = (name: string) => ({
    __typename: "CheckRun",
    name,
    status: "COMPLETED",
    conclusion: "SUCCESS",
  });
  const green = {
    state: "OPEN",
    isDraft: false,
    baseRefName: "main",
    headRefOid: SHA,
    changedFiles: 3,
    files: [
      { path: "src/app/page.tsx" },
      { path: "docs/HANDOFF.md" },
      { path: "docs/decisions/ui.md" },
    ],
    statusCheckRollup: ["CI", "e2e", "docker-smoke", "audit"].map(check),
  };

  function merge(pr: object, env: Record<string, string> = {}) {
    writeFileSync(prFile, JSON.stringify(pr));
    return run(bash(MERGE), {
      PATH: `${bin}:${process.env.PATH}`,
      GH_STUB_PR: prFile,
      GH_STUB_CODEOWNERS: CODEOWNERS,
      ...env,
    });
  }
  const withFiles = (...paths: string[]) => ({
    ...green,
    changedFiles: paths.length,
    files: paths.map((p) => ({ path: p })),
  });

  it("allows a green, open PR on main with no code-zone file", () => {
    const { status, stderr } = merge(green);
    expect(stderr).toBe("");
    expect(status).toBe(0);
  });

  it.each([
    ["merged already", { ...green, state: "MERGED" }, "not open"],
    ["a draft", { ...green, isDraft: true }, "draft"],
    ["into another base", { ...green, baseRefName: "dev" }, "main"],
    ["a newer head", { ...green, headRefOid: "f".repeat(40) }, "head"],
    [
      "a check still running",
      {
        ...green,
        statusCheckRollup: [
          ...green.statusCheckRollup.slice(1),
          { ...check("CI"), status: "IN_PROGRESS", conclusion: "" },
        ],
      },
      "did not pass",
    ],
    [
      "a failed check",
      {
        ...green,
        statusCheckRollup: [
          ...green.statusCheckRollup.slice(1),
          { ...check("CI"), conclusion: "FAILURE" },
        ],
      },
      "did not pass",
    ],
    [
      "a missing required check",
      { ...green, statusCheckRollup: green.statusCheckRollup.slice(1) },
      "no passed run of: CI",
    ],
    ["no checks yet", { ...green, statusCheckRollup: [] }, "no passed run"],
    ["a money file", withFiles("src/lib/money.ts"), "code-zone"],
    [
      "a feature schema",
      withFiles("src/features/expense/schema.ts"),
      "code-zone",
    ],
    [
      "a migration",
      withFiles("prisma/migrations/1/migration.sql"),
      "code-zone",
    ],
    ["the guard", withFiles(".claude/hooks/guard.mjs"), "code-zone"],
    ["CI", withFiles(".github/workflows/ci.yml"), "code-zone"],
    ["CLAUDE.md", withFiles("CLAUDE.md"), "code-zone"],
    ["package.json", withFiles("package.json"), "code-zone"],
    ["a file list cut short", { ...green, changedFiles: 120 }, "listed 3"],
    [
      "a rename",
      {
        ...green,
        changedFiles: 1,
        files: [{ path: "src/lib/moneyFormat.ts", changeType: "RENAMED" }],
      },
      "renames",
    ],
  ])("blocks %s", (_, pr, reason) => {
    const { status, stderr } = merge(pr);
    expect(status).toBe(2);
    expect(stderr).toContain(reason);
  });

  it.each([
    ["a pattern without a leading /", "*.sql @x\n"],
    ["a ** pattern", "/docs/**/x.md @x\n"],
  ])("blocks when CODEOWNERS on main has %s", (_, text) => {
    const owners = path.join(base, "CODEOWNERS.odd");
    writeFileSync(owners, text);
    const { status, stderr } = merge(green, { GH_STUB_CODEOWNERS: owners });
    expect(status).toBe(2);
    expect(stderr).toContain("cannot read");
  });

  it("blocks when GitHub cannot be asked", () => {
    const { status, stderr } = merge(green, { GH_STUB_FAIL: "1" });
    expect(status).toBe(2);
    expect(stderr).toContain("could not ask GitHub");
  });
});
