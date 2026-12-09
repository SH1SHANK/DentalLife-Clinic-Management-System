import { execFileSync } from "node:child_process"
import { assertIsolatedSupabaseUrl } from "../guard/test-environment.ts"

export function localSupabase() {
  const stack = process.env.SUPABASE_STACK
  const args = ["status", "--output-format", "json"]
  if (stack) args.push("--stack", stack)
  const raw = execFileSync("supabase", args, { encoding: "utf8" })
  const { identity, env } = JSON.parse(raw) as {
    identity?: { id?: string }
    env?: { API_URL?: string; ANON_KEY?: string; SERVICE_ROLE_KEY?: string }
  }
  if (!env?.ANON_KEY || !env.SERVICE_ROLE_KEY) {
    throw new Error("Run supabase start for an isolated loopback stack before Playwright.")
  }
  const apiUrl = assertIsolatedSupabaseUrl(env.API_URL, "supabase status API_URL")
  return {
    apiUrl: apiUrl.origin,
    anonKey: env.ANON_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY,
    stackId: identity?.id,
  }
}
