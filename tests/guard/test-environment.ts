import path from "node:path"

// Fail-closed guard for every automated test surface.
// Automated tests must only ever reach an isolated loopback Supabase stack.

export const TEST_BUILD_OUT_DIR = ".playwright-build"
export const TEST_ENV_DIR = "tests/e2e/env"

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])
const LOOPBACK_IPV4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/
const HOSTED_SUPABASE_HOST = /(^|\.)supabase\.(co|com)$/i

export class TestEnvironmentError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "TestEnvironmentError"
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return LOOPBACK_HOSTNAMES.has(host) || LOOPBACK_IPV4.test(host)
}

function parseUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.trim() === "") return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function describeUrl(url: URL): string {
  return `${url.protocol}//${url.host}`
}

export function assertIsolatedSupabaseUrl(value: unknown, source: string): URL {
  const url = parseUrl(value)
  if (!url) {
    throw new TestEnvironmentError(
      `${source}: expected an absolute Supabase URL, received ${String(value)}`,
    )
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TestEnvironmentError(
      `${source}: refusing the ${url.protocol} endpoint ${describeUrl(url)}`,
    )
  }
  if (HOSTED_SUPABASE_HOST.test(url.hostname)) {
    throw new TestEnvironmentError(
      `${source}: refusing the hosted Supabase endpoint ${describeUrl(url)}`,
    )
  }
  if (!isLoopbackHostname(url.hostname)) {
    throw new TestEnvironmentError(
      `${source}: refusing the non-loopback endpoint ${describeUrl(url)}`,
    )
  }
  return url
}

export function assertIsolatedRequestUrl(value: unknown, source: string): void {
  const url = value instanceof URL ? value : parseUrl(value)
  if (!url) {
    throw new TestEnvironmentError(`${source}: blocked a request to ${String(value)}`)
  }
  if (!isLoopbackHostname(url.hostname)) {
    throw new TestEnvironmentError(
      `${source}: blocked a request to the non-loopback host ${url.host}`,
    )
  }
}

// Any environment value that parses as a URL must not name a hosted Supabase
// project, and any Supabase-named variable must not point outside loopback.
export function assertIsolatedSupabaseEnv(
  env: Record<string, unknown>,
  source = "environment",
): void {
  for (const [key, value] of Object.entries(env)) {
    const url = parseUrl(value)
    if (!url) continue
    if (HOSTED_SUPABASE_HOST.test(url.hostname)) {
      throw new TestEnvironmentError(
        `${source} ${key}: refusing the hosted Supabase endpoint ${describeUrl(url)}`,
      )
    }
    if (/supabase/i.test(key) && !isLoopbackHostname(url.hostname)) {
      throw new TestEnvironmentError(
        `${source} ${key}: refusing the non-loopback endpoint ${describeUrl(url)}`,
      )
    }
  }
}

export function assertIsolatedTestBuild(options: {
  env: Record<string, unknown>
  envDir: string | false
  outDir: string
  root: string
}): void {
  const { env, envDir, outDir, root } = options
  assertIsolatedSupabaseEnv(env, "test build environment")
  // `false` disables environment file loading entirely, which is stricter than
  // reading from the isolated directory.
  if (envDir !== false && path.resolve(root, envDir) !== path.resolve(root, TEST_ENV_DIR)) {
    throw new TestEnvironmentError(
      `test builds must read environment files from ${TEST_ENV_DIR}, received ${envDir}`,
    )
  }
  if (path.resolve(root, outDir) !== path.resolve(root, TEST_BUILD_OUT_DIR)) {
    throw new TestEnvironmentError(
      `test builds must write to ${TEST_BUILD_OUT_DIR}, received ${outDir}`,
    )
  }
}

export function assertRegularBuildOutput(options: { outDir: string; root: string }): void {
  const { outDir, root } = options
  if (path.resolve(root, outDir) === path.resolve(root, TEST_BUILD_OUT_DIR)) {
    throw new TestEnvironmentError(
      `regular builds must not write to the isolated test directory ${TEST_BUILD_OUT_DIR}`,
    )
  }
}
