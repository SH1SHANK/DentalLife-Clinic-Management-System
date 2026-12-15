import { defineConfig, devices } from "@playwright/test"
import { localSupabase } from "./tests/e2e/local-supabase"
import { assertIsolatedSupabaseEnv } from "./tests/guard/test-environment.ts"

const supabase = localSupabase()

const browserEnv = {
  ...process.env,
  VITE_SUPABASE_URL: supabase.apiUrl,
  VITE_SUPABASE_ANON_KEY: supabase.anonKey,
}

// Fail closed before the browser server or any spec is started.
assertIsolatedSupabaseEnv(browserEnv, "playwright environment")

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  snapshotPathTemplate:
    "{testDir}/{testFileDir}/__snapshots__/{arg}-{projectName}{ext}",
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      animations: "disabled",
      maxDiffPixelRatio: 0.03,
    },
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    // WebKit (Desktop Safari) guards the file-chooser activation path:
    // Chromium cannot reproduce Safari's picker-cancellation behaviour.
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
    },
  ],
  webServer: {
    command: "npm run build:test && npm run preview:test -- --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: false,
    timeout: 60_000,
    env: browserEnv,
  },
})
