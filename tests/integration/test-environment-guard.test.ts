// @vitest-environment node
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import {
  TEST_BUILD_OUT_DIR,
  TEST_ENV_DIR,
  TestEnvironmentError,
  assertIsolatedRequestUrl,
  assertIsolatedSupabaseEnv,
  assertIsolatedSupabaseUrl,
  assertIsolatedTestBuild,
  assertRegularBuildOutput,
  isLoopbackHostname,
} from "../guard/test-environment.ts"
import { installLoopbackNetworkGuard } from "../guard/network-guard.ts"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const hostedUrl = "https://ivuxbezewdyteqzeizvx.supabase.co"
const hostedHost = new URL(hostedUrl).hostname
const fixtures: string[] = []

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(repoRoot, relativePath), "utf8")
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

function runResolver(apiUrl: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guard-resolver-"))
  fixtures.push(dir)
  const bin = path.join(dir, "bin")
  fs.mkdirSync(bin)
  const status = {
    identity: { id: "a".repeat(64) },
    env: { API_URL: apiUrl, ANON_KEY: "anon", SERVICE_ROLE_KEY: "service", DB_URL: "" },
  }
  fs.writeFileSync(path.join(bin, "supabase"), `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(status)}\nJSON\n`, {
    mode: 0o755,
  })
  fs.writeFileSync(
    path.join(bin, "docker"),
    "#!/bin/sh\necho 'supabase-guard-database-1|ghcr.io/supabase/cli/postgres:17'\n",
    { mode: 0o755 },
  )
  return spawnSync(
    "bash",
    [
      "-c",
      `set -euo pipefail; source "${path.join(repoRoot, "scripts/lib/local-supabase.sh")}"; resolve_local_supabase; printf 'CONTAINER=%s\\n' "$DB_CONTAINER"`,
    ],
    {
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    },
  )
}

describe("isolated Supabase URL policy", () => {
  test.each([
    "http://127.0.0.1:54321",
    "http://localhost:54321",
    "https://localhost",
    "http://[::1]:54321",
    "http://127.0.0.5:8080",
  ])("accepts the loopback endpoint %s", (value) => {
    expect(assertIsolatedSupabaseUrl(value, "test").origin).toBe(new URL(value).origin)
  })

  test.each([
    hostedUrl,
    "https://api.supabase.com",
    "https://aws-0-ap-south-1.pooler.supabase.com",
    "http://10.0.0.5:54321",
    "http://127.0.0.1.evil.example",
    "http://localhost.evil.example",
    "http://127.0.0.1@evil.example",
    "postgres://postgres@db.internal:5432/postgres",
  ])("refuses the endpoint %s", (value) => {
    expect(() => assertIsolatedSupabaseUrl(value, "test")).toThrow(TestEnvironmentError)
  })

  test.each(["", "   ", "not-a-url", undefined, null, 42])(
    "refuses the unusable value %s",
    (value) => {
      expect(() => assertIsolatedSupabaseUrl(value, "test")).toThrow(TestEnvironmentError)
    },
  )

  test("names the hosted project in the refusal", () => {
    expect(() => assertIsolatedSupabaseUrl(hostedUrl, "VITE_SUPABASE_URL")).toThrow(
      /hosted Supabase endpoint/,
    )
  })

  test("recognizes loopback hostnames only", () => {
    expect(isLoopbackHostname("localhost")).toBe(true)
    expect(isLoopbackHostname("127.0.0.1")).toBe(true)
    expect(isLoopbackHostname("[::1]")).toBe(true)
    expect(isLoopbackHostname(hostedHost)).toBe(false)
    expect(isLoopbackHostname("localhost.evil.example")).toBe(false)
  })
})

describe("environment scan", () => {
  test("accepts an isolated environment", () => {
    expect(() =>
      assertIsolatedSupabaseEnv({
        VITE_SUPABASE_URL: "http://127.0.0.1:28744",
        VITE_SUPABASE_ANON_KEY: "synthetic-test-anon-key",
        SUPABASE_ACCESS_TOKEN: "sbp_not_a_url",
      }),
    ).not.toThrow()
  })

  test("refuses a hosted value under any key", () => {
    expect(() => assertIsolatedSupabaseEnv({ SOME_ENDPOINT: hostedUrl })).toThrow(
      /hosted Supabase endpoint/,
    )
  })

  test("refuses a non-loopback value under a Supabase key", () => {
    expect(() =>
      assertIsolatedSupabaseEnv({ SUPABASE_DB_URL: "postgres://user@db.internal:5432/postgres" }),
    ).toThrow(/non-loopback endpoint/)
  })

  test("ignores values that are not URLs", () => {
    expect(() => assertIsolatedSupabaseEnv({ SUPABASE_STACK: "hms-auth-test" })).not.toThrow()
  })
})

describe("request guard", () => {
  test("allows loopback requests and blocks everything else", () => {
    expect(() => assertIsolatedRequestUrl("http://127.0.0.1:28744/rest/v1/patients", "t")).not.toThrow()
    expect(() => assertIsolatedRequestUrl(new URL("http://localhost:5173/"), "t")).not.toThrow()
    expect(() => assertIsolatedRequestUrl(`${hostedUrl}/auth/v1/token`, "t")).toThrow(
      TestEnvironmentError,
    )
    expect(() => assertIsolatedRequestUrl("/relative", "t")).toThrow(TestEnvironmentError)
  })
})

describe("installed network guard", () => {
  const originalFetch = globalThis.fetch
  const transport = vi.fn(async () => new Response(null, { status: 204 }))

  beforeAll(() => {
    globalThis.fetch = transport as unknown as typeof fetch
    installLoopbackNetworkGuard()
  })

  afterAll(() => {
    globalThis.fetch = originalFetch
  })

  test("blocks a hosted request before it reaches the transport", async () => {
    await expect(globalThis.fetch(`${hostedUrl}/auth/v1/token`)).rejects.toThrow(
      TestEnvironmentError,
    )
    expect(transport).not.toHaveBeenCalled()
  })

  test("lets a loopback request through to the transport", async () => {
    await expect(globalThis.fetch("http://127.0.0.1:28744/rest/v1/patients")).resolves.toBeInstanceOf(
      Response,
    )
    expect(transport).toHaveBeenCalledTimes(1)
  })

  test("re-wraps a stubbed transport instead of trusting it", async () => {
    const stub = vi.fn(async () => new Response(null, { status: 204 }))
    globalThis.fetch = stub as unknown as typeof fetch
    installLoopbackNetworkGuard()
    await expect(globalThis.fetch(hostedUrl)).rejects.toThrow(TestEnvironmentError)
    expect(stub).not.toHaveBeenCalled()
  })
})

describe("test build isolation", () => {
  const root = "/repo"
  const isolatedEnv = { VITE_SUPABASE_URL: "http://127.0.0.1:54321" }

  test("accepts the isolated directory and environment", () => {
    expect(() =>
      assertIsolatedTestBuild({
        env: isolatedEnv,
        envDir: path.join(root, TEST_ENV_DIR),
        outDir: path.join(root, TEST_BUILD_OUT_DIR),
        root,
      }),
    ).not.toThrow()
    expect(() =>
      assertIsolatedTestBuild({
        env: isolatedEnv,
        envDir: false,
        outDir: path.join(root, TEST_BUILD_OUT_DIR),
        root,
      }),
    ).not.toThrow()
  })

  test("refuses the regular output directory", () => {
    expect(() =>
      assertIsolatedTestBuild({
        env: isolatedEnv,
        envDir: path.join(root, TEST_ENV_DIR),
        outDir: path.join(root, "dist"),
        root,
      }),
    ).toThrow(/must write to/)
  })

  test("refuses the repository environment directory", () => {
    expect(() =>
      assertIsolatedTestBuild({
        env: isolatedEnv,
        envDir: root,
        outDir: path.join(root, TEST_BUILD_OUT_DIR),
        root,
      }),
    ).toThrow(/must read environment files from/)
  })

  test("refuses a hosted environment", () => {
    expect(() =>
      assertIsolatedTestBuild({
        env: { VITE_SUPABASE_URL: hostedUrl },
        envDir: path.join(root, TEST_ENV_DIR),
        outDir: path.join(root, TEST_BUILD_OUT_DIR),
        root,
      }),
    ).toThrow(/hosted Supabase endpoint/)
  })

  test("keeps regular builds out of the test directory", () => {
    expect(() =>
      assertRegularBuildOutput({ outDir: path.join(root, TEST_BUILD_OUT_DIR), root }),
    ).toThrow(TestEnvironmentError)
    expect(() => assertRegularBuildOutput({ outDir: path.join(root, "dist"), root })).not.toThrow()
  })
})

describe("wiring", () => {
  test("vitest and Playwright fail closed before a test runs", () => {
    expect(readRepoFile("vitest.config.ts")).toContain("assertIsolatedSupabaseEnv")
    expect(readRepoFile("playwright.config.ts")).toContain("assertIsolatedSupabaseEnv")
    expect(readRepoFile("tests/setup.ts")).toContain("installLoopbackNetworkGuard")
    expect(readRepoFile("tests/setup.ts")).toContain("assertIsolatedSupabaseEnv")
    expect(readRepoFile("tests/e2e/local-supabase.ts")).toContain("assertIsolatedSupabaseUrl")
  })

  test("the browser suite builds and previews through the isolated config", () => {
    const config = readRepoFile("playwright.config.ts")
    expect(config).toContain("npm run build:test")
    expect(config).toContain("npm run preview:test")
    expect(config).not.toContain("--outDir")

    const pkg = JSON.parse(readRepoFile("package.json")) as { scripts: Record<string, string> }
    expect(pkg.scripts["build:test"]).toContain("vite.test.config.ts")
    expect(pkg.scripts["preview:test"]).toContain("vite.test.config.ts")
    expect(pkg.scripts.build).not.toContain("vite.test.config.ts")
  })

  test("the isolated build config guards its environment and output", () => {
    const testConfig = readRepoFile("vite.test.config.ts")
    expect(testConfig).toContain("assertIsolatedTestBuild")
    expect(testConfig).toContain("TEST_ENV_DIR")
    expect(testConfig).toContain("TEST_BUILD_OUT_DIR")
    expect(testConfig).toContain("createConfig([testBuildGuard()])")
    expect(testConfig).not.toContain("regularBuildGuard")
    expect(readRepoFile("vite.config.ts")).toContain("assertRegularBuildOutput")
    const regularConfig = readRepoFile("vite.config.ts")
    expect(regularConfig).toContain("createConfig([")
    expect(regularConfig).toContain("regularBuildGuard(),")
    // Source-map upload is production-build-only and token-gated.
    // Sentry retired (Phase 2): no Sentry plugin wiring may return;
    // the PostHog SDK chunk stays named + precache-excluded.
    expect(regularConfig).not.toContain("sentryPlugins(")
    expect(regularConfig).toContain('name: "posthog-sdk"')
  })

  test("the isolated environment directory holds no environment file", () => {
    const entries = fs.readdirSync(path.join(repoRoot, TEST_ENV_DIR))
    expect(entries.filter((entry) => entry.startsWith(".env"))).toEqual([])
  })

  test("Edge Function tests run without network permission", () => {
    const deno = JSON.parse(readRepoFile("supabase/functions/deno.json")) as {
      tasks: Record<string, string>
    }
    expect(deno.tasks.test).toContain("deno test")
    expect(deno.tasks.test).not.toMatch(/--allow-(net|all)\b|(^|\s)-A(\s|$)/)
  })
})

describe("repository scan", () => {
  const scanRoots = ["tests", "scripts/lib", "supabase/tests", ".github/workflows"]
  const scanFiles = [
    "vitest.config.ts",
    "playwright.config.ts",
    "vite.config.ts",
    "vite.test.config.ts",
    "package.json",
  ]
  const exempt = new Set([
    "tests/guard/test-environment.ts",
    "tests/integration/test-environment-guard.test.ts",
    // Uptime tripwire only: probes tunnel reachability with an empty
    // POST (token validation rejects it); never reads or writes data.
    ".github/workflows/uptime.yml",
  ])
  const hostedPattern = /(?:[a-z0-9-]+\.)+supabase\.(?:co|com)\b/i

  test("no automated test surface names a hosted Supabase endpoint", () => {
    const candidates = [
      ...scanRoots.flatMap((dir) => walk(path.join(repoRoot, dir))),
      ...scanFiles.map((file) => path.join(repoRoot, file)),
      ...fs
        .readdirSync(path.join(repoRoot, "scripts"))
        .filter((name) => name.startsWith("test-"))
        .map((name) => path.join(repoRoot, "scripts", name)),
    ]
    const offenders: string[] = []
    for (const file of candidates) {
      if (!fs.statSync(file).isFile()) continue
      const relative = path.relative(repoRoot, file).split(path.sep).join("/")
      if (exempt.has(relative)) continue
      if (hostedPattern.test(fs.readFileSync(file, "utf8"))) offenders.push(relative)
    }
    expect(offenders).toEqual([])
  })
})

describe("shell resolver", () => {
  test("refuses a hosted Supabase project", () => {
    const result = runResolver(hostedUrl)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("refusing to run against a hosted Supabase project")
  })

  test("refuses a non-loopback API host", () => {
    const result = runResolver("http://10.0.0.5:54321")
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("refusing to run against non-loopback API URL")
  })

  test("accepts a loopback stack", () => {
    const result = runResolver("http://127.0.0.1:54321")
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain("CONTAINER=supabase-guard-database-1")
  })
})

afterAll(() => {
  for (const dir of fixtures) fs.rmSync(dir, { recursive: true, force: true })
})
