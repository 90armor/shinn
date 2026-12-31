import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// Own port: the Docker dev app holds 3000.
const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
// The same build with signing in on, for e2e/signIn.spec.ts.
const SIGN_IN_PORT = 3101;
// Own scratch DB, never ./data/dev.db or ./data/docker.db. Migrated with
// db:deploy and never reset: every test creates its own group.
const DATABASE_URL = `file:${path.join(__dirname, "data", "e2e.db")}`;
// A file of its own: two servers writing to one SQLite file refuse each other.
const SIGN_IN_DATABASE_URL = `file:${path.join(__dirname, "data", "e2e-signin.db")}`;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // A flaky test must fail, not pass on a retry.
  retries: 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    // Dialogs slide in, so a box measured right after opening would still be
    // moving. e2e/modalMotion.spec.ts turns the motion on again.
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Started one after the other: the second uses the first one's build.
  webServer: [
    {
      // Production build, not `next dev`: Cache Components behaves differently
      // in dev, and this is what users get.
      command: `npm run db:deploy && npm run build && npm run start -- --hostname 127.0.0.1 --port ${PORT}`,
      // 200 only when SQLite answers, so tests never start against a broken DB.
      url: `${BASE_URL}/api/health`,
      // Merged over process.env; dotenv and Next never override a set variable.
      env: { DATABASE_URL },
      // Never test against whatever else might be listening on the port.
      reuseExistingServer: false,
      // Covers db:deploy + next build + start.
      timeout: 240_000,
    },
    {
      command: `npm run db:deploy && npm run start -- --hostname 127.0.0.1 --port ${SIGN_IN_PORT}`,
      url: `http://127.0.0.1:${SIGN_IN_PORT}/api/health`,
      env: {
        DATABASE_URL: SIGN_IN_DATABASE_URL,
        GOOGLE_CLIENT_ID: "e2e-client",
        GOOGLE_CLIENT_SECRET: "e2e-secret",
        // Google's token answer, made up: nothing here reaches Google.
        NODE_OPTIONS: `--import ${pathToFileURL(path.join(__dirname, "e2e", "fakeGoogle.mjs"))}`,
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
