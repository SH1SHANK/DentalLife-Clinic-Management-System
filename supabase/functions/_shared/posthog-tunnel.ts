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
  "/i/v1/logs",
  "/i/v0/e/",
  "/i/v0/e",
  "/batch/",
  "/batch",
  "/decide/",
  "/decide",
  "/flags/",
  "/flags",
  "/e/",
  "/e",
])

const MAX_DECOMPRESSED_BYTES = 2 * 1024 * 1024

/**
 * Gunzip a request body (capped) and return its text, or null when
 * the bytes are not a gzip stream within the cap.
 */
async function gunzipToText(bytes: Uint8Array): Promise<string | null> {
  try {
    const stream = new Blob([bytes.slice()]).stream().pipeThrough(
      new DecompressionStream("gzip"),
    )
    const reader = stream.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_DECOMPRESSED_BYTES) return null
      chunks.push(value)
    }
    const merged = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    return new TextDecoder().decode(merged)
  } catch {
    return null
  }
}

/**
 * Extract the project token from a tunnel POST body given its raw
 * bytes. Handles three SDK wire forms: plain JSON, the base64
 * `{ data, compression }` envelope, and raw gzipped bytes
 * (`best-available` compression). Returns null when no token can
 * be established (caller rejects). Decompressed output is capped
 * to bound zip-bomb risk; the original body is still forwarded
 * byte-identical when accepted.
 */
const TOKEN_SHAPE_PATTERN = /phc_[A-Za-z0-9_-]{10,}/g

/**
 * Bounded deep scan for a project-token-shaped string anywhere in
 * a parsed JSON value (OTLP logs payloads carry the token inside
 * resource attributes rather than a top-level field).
 */
function findTokenDeep(value: unknown, depth: number): string | null {
  if (typeof value === "string") {
    const match = value.match(TOKEN_SHAPE_PATTERN)
    return match?.[0] ?? null
  }
  if (depth < 0 || value === null || value === undefined) return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findTokenDeep(item, depth - 1)
      if (found) return found
    }
    return null
  }
  if (typeof value === "object") {
    for (const item of Object.values(value)) {
      const found = findTokenDeep(item, depth - 1)
      if (found) return found
    }
  }
  return null
}

export async function extractPayloadTokenFromBytes(
  bytes: Uint8Array,
): Promise<string | null> {
  const text = new TextDecoder().decode(bytes)
  const direct = await extractPayloadToken(text)
  if (direct) return direct
  try {
    const deep = findTokenDeep(JSON.parse(text), 6)
    if (deep) return deep
  } catch {
    // Not JSON text — fall through to the gzip path.
  }
  const decompressed = await gunzipToText(bytes)
  if (!decompressed) return null
  const inner = await extractPayloadToken(decompressed)
  if (inner) return inner
  try {
    return findTokenDeep(JSON.parse(decompressed), 6)
  } catch {
    return null
  }
}

/**
 * Extract the project token from a tunnel POST body. Handles both
 * plain JSON envelopes and the SDK's compressed form
 * (`{ data: "<base64-gzip>", compression: "gzip" }`). Returns null
 * when no token can be established (caller rejects). Decompressed
 * output is capped to bound zip-bomb risk; the original body is
 * still forwarded byte-identical when accepted.
 */
export async function extractPayloadToken(
  bodyText: string,
): Promise<string | null> {
  let parsed: unknown
  try {
    parsed = JSON.parse(bodyText)
  } catch {
    return null
  }
  const direct = extractToken(parsed)
  if (direct) return direct
  const data = (parsed as Record<string, unknown> | null)?.data
  if (typeof data !== "string") return null
  try {
    const gzipped = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const stream = new Blob([gzipped]).stream().pipeThrough(
      new DecompressionStream("gzip"),
    )
    const reader = stream.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_DECOMPRESSED_BYTES) return null
      chunks.push(value)
    }
    const merged = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    const inner: unknown = JSON.parse(new TextDecoder().decode(merged))
    return extractToken(inner)
  } catch {
    return null
  }
}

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
 * Project token from a URL query string (the SDK logs transport
 * sends `?token=<project-token>` alongside the OTLP body).
 */
export function tokenFromQueryString(search: string): string | null {
  try {
    return new URLSearchParams(search).get("token")
  } catch {
    return null
  }
}

/**
 * Decide whether a tunnel request may be forwarded. `pathname` is
 * the path AFTER the function slug (e.g. "/i/v0/e/").
 */
export function decideTunnelForward(input: {
  method: string
  pathname: string
  bodyBytes: number
  /** Project token extracted from the payload (see extractPayloadToken). */
  token: string | null
  expectedToken: string | undefined
}): TunnelDecision {
  // Reject dot segments outright: the upstream URL is built with
  // the URL constructor, which would resolve "/flags/../x" past
  // the allowlist prefixes below.
  if (input.pathname.split("/").some((segment) => segment === "." || segment === "..")) {
    return { action: "reject", status: 400, error: "Invalid path." }
  }
  if (input.method === "GET") {
    // Read-only SDK config endpoints (remote config + feature flags).
    // These carry no body and no credentials beyond the public
    // project token; forwarding them keeps the SDK fully functional
    // through the tunnel instead of degrading to defaults. Prefixes
    // require a path boundary ("/flags" alone or "/flags/…").
    const { pathname } = input
    if (
      pathname === "/flags" ||
      pathname.startsWith("/flags/") ||
      pathname.startsWith("/array/") ||
      pathname.startsWith("/static/") ||
      pathname === "/api/surveys" ||
      pathname.startsWith("/api/surveys/")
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
  if (input.token !== expected) {
    return { action: "reject", status: 401, error: "Invalid project token." }
  }
  return { action: "forward", upstreamPath: input.pathname, method: "POST" }
}
