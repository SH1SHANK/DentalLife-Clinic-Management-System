/**
 * Pure forwarding logic for the PostHog tunnel Edge Function
 * (supabase/functions/posthog-tunnel). Kept SDK-free so it can be
 * unit-tested under `deno task test`.
 *
 * The tunnel exists because client-side blockers routinely drop
 * direct ingestion POSTs to analytics domains (verified in
 * development: ERR_BLOCKED_BY_CLIENT in the verification browser).
 * It forwards browser SDK payloads to the fixed PostHog ingestion
 * host only after validating the payload shape:
 * - project token in the body must match the configured token
 *   (the browser token is public by design; this still prevents
 *   using the tunnel as an open relay for other projects),
 * - path must be one of the SDK's ingestion endpoints,
 * - body size is capped.
 * Nothing is logged: payloads pass through untouched.
 */

export const POSTHOG_INGESTION_HOST = "https://us.i.posthog.com"

const MAX_BODY_BYTES = 1024 * 1024

const ALLOWED_PATHS: ReadonlySet<string> = new Set([
  "/i/v0/e/",
  "/i/v0/e",
  "/batch/",
  "/batch",
  "/decide/",
  "/decide",
  "/e/",
  "/e",
])

export type TunnelDecision =
  | { action: "forward"; upstreamPath: string; method: "GET" | "POST" }
  | { action: "reject"; status: number; error: string }

function extractToken(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const record = body as Record<string, unknown>
  if (typeof record.api_key === "string") return record.api_key
  if (typeof record.token === "string") return record.token
  if (Array.isArray(record.batch)) {
    for (const item of record.batch) {
      if (item && typeof item === "object") {
        const token = (item as Record<string, unknown>).token
        if (typeof token === "string") return token
      }
    }
  }
  return null
}

/**
 * Decide whether a tunnel request may be forwarded. `pathname` is
 * the path AFTER the function slug (e.g. "/i/v0/e/").
 */
export function decideTunnelForward(input: {
  method: string
  pathname: string
  bodyBytes: number
  body: unknown
  expectedToken: string | undefined
}): TunnelDecision {
  if (input.method === "GET") {
    // Read-only SDK config endpoints (remote config + feature flags).
    // These carry no body and no credentials beyond the public
    // project token; forwarding them keeps the SDK fully functional
    // through the tunnel instead of degrading to defaults.
    if (
      input.pathname.startsWith("/flags") ||
      input.pathname.startsWith("/array/")
    ) {
      return { action: "forward", upstreamPath: input.pathname, method: "GET" }
    }
    return { action: "reject", status: 405, error: "Method not allowed." }
  }
  if (input.method !== "POST") {
    return { action: "reject", status: 405, error: "Method not allowed." }
  }
  if (!ALLOWED_PATHS.has(input.pathname)) {
    return { action: "reject", status: 404, error: "Unknown ingestion path." }
  }
  if (input.bodyBytes > MAX_BODY_BYTES) {
    return { action: "reject", status: 413, error: "Payload too large." }
  }
  const expected = input.expectedToken?.trim()
  if (!expected) {
    return { action: "reject", status: 503, error: "Tunnel not configured." }
  }
  if (extractToken(input.body) !== expected) {
    return { action: "reject", status: 401, error: "Invalid project token." }
  }
  return { action: "forward", upstreamPath: input.pathname, method: "POST" }
}
