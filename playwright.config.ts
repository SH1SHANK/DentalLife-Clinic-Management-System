import { execFileSync } from "node:child_process"
import { defineConfig, devices } from "@playwright/test"

function resolveLocalSupabaseEnv(): {
  apiUrl: string
  anonKey: string
  serviceRoleKey: string
} {
  if (
    process.env.E2E_SUPABASE_URL &&
    process.env.E2E_SUPABASE_ANON_KEY &&
    process.env.E2E_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return {
      apiUrl: process.env.E2E_SUPABASE_URL,
      anonKey: process.env.E2E_SUPABASE_ANON_KEY,
      serviceRoleKey: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY,
    }
  }

  const raw = execFileSync("supabase", ["status", "--output-format", "json"], {
    encoding: "utf8",
  })
  const parsed = JSON.parse(raw) as {
    env?: {
      API_URL?: string
      ANON_KEY?: string
      SERVICE_ROLE_KEY?: string
    }
  }
  const env = parsed.env ?? {}

  if (!env.API_URL || !env.ANON_KEY || !env.SERVICE_ROLE_KEY) {
    throw new Error(
      "Local Supabase stack must be running (`supabase start`) before running E2E tests.",
    )
  }

  return {
    apiUrl: env.API_URL,
    anonKey: env.ANON_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY,
  }
}

const localSupabase = resolveLocalSupabaseEnv()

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
  ],
  webServer: {
    command: "npm run dev -- --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      ...process.env,
      E2E_SUPABASE_URL: localSupabase.apiUrl,
      E2E_SUPABASE_ANON_KEY: localSupabase.anonKey,
      E2E_SUPABASE_SERVICE_ROLE_KEY: localSupabase.serviceRoleKey,
      VITE_SUPABASE_URL: localSupabase.apiUrl,
      VITE_SUPABASE_ANON_KEY: localSupabase.anonKey,
    },
  },
})
