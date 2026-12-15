/**
 * PostHog capture for Supabase Edge Functions (Deno).
 *
 * There is no supported PostHog Deno SDK, and the Node SDK is not
 * appropriate for the Edge isolate, so this is a small REST adapter
 * against the ingestion API (`POST /i/v0/e/`) — no dependencies, no
 * import-map entries. It mirrors the Sentry Edge module's contract:
 * dynamically defensive, never throws, and a missing token simply
 * leaves capture disabled (functions behave exactly as before).
 *
 * Privacy: messages/stacks pass through the same phone/email/OP
 * scrubbers as the Sentry pipeline plus URL collapsing; no request
 * headers, bodies, or clinical payloads are ever attached. The
 * distinct id is a per-isolate random UUID (anonymous, rotates with
 * the isolate); the raw client IP is not sent by this adapter (the
 * platform still sees it as transport metadata).
 */

const PHONE_PATTERN = /\+?\d[\d\s-]{8,}\d/g
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.]+/g
const OP_PATTERN = /\b\d{4}-\d{4}\b/g
const URL_PATTERN = /https?:\/\/\S+/g
const FUNCTION_SLUG_PATTERN = /^\/functions\/v1\/([a-z0-9-]+)/i

const isolateDistinctId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `edge-${Date.now()}`

function scrub(value: string): string {
  return value
    .replace(PHONE_PATTERN, "[phone]")
    .replace(EMAIL_PATTERN, "[email]")
    .replace(OP_PATTERN, "[op]")
    .replace(URL_PATTERN, "[url]")
}

/** Function slug from the request URL (e.g. /functions/v1/google-calendar). */
export function edgeFunctionSlug(request: Request): string {
  try {
    const match = new URL(request.url).pathname.match(FUNCTION_SLUG_PATTERN)
    return match?.[1] ?? "unknown"
  } catch {
    return "unknown"
  }
}

export interface EdgeExceptionPayload {
  event: "$exception"
  distinct_id: string
  properties: Record<string, string>
}

/** Build the sanitized capture payload (pure; unit-tested). */
export function buildEdgeExceptionPayload(
  error: unknown,
  functionSlug: string,
  release: string | undefined,
): EdgeExceptionPayload {
  const rawMessage =
    error instanceof Error ? error.message : String(error ?? "Unknown error")
  const properties: Record<string, string> = {
    $exception_type: error instanceof Error ? error.name : "Error",
    $exception_message: scrub(rawMessage).slice(0, 500) || "Unknown error",
    source: "edge",
    edge_function: functionSlug,
  }
  if (error instanceof Error && typeof error.stack === "string") {
    properties.$exception_stack_trace = scrub(error.stack).slice(0, 8000)
  }
  if (release) properties.release = release
  return { event: "$exception", distinct_id: isolateDistinctId, properties }
}

function schedule(promise: Promise<unknown>): Promise<void> {
  try {
    const runtime = (
      globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
    ).EdgeRuntime
    if (runtime && typeof runtime.waitUntil === "function") {
      runtime.waitUntil(promise)
      return Promise.resolve()
    }
  } catch {
    // Fall through to awaiting below.
  }
  return promise.then(() => undefined)
}

/**
 * Capture an Edge exception to PostHog. Never throws. No-ops when
 * `POSTHOG_PROJECT_TOKEN` is unset.
 */
export async function captureEdgeException(
  error: unknown,
  request?: Request,
): Promise<void> {
  try {
    const token = Deno.env.get("POSTHOG_PROJECT_TOKEN")?.trim()
    if (!token) return
    const host =
      Deno.env.get("POSTHOG_HOST")?.trim() || "https://us.i.posthog.com"
    const release =
      Deno.env.get("POSTHOG_RELEASE")?.trim() ||
      Deno.env.get("SENTRY_RELEASE")?.trim() ||
      undefined
    const payload = buildEdgeExceptionPayload(
      error,
      request ? edgeFunctionSlug(request) : "unknown",
      release,
    )
    const send = fetch(`${host.replace(/\/$/, "")}/i/v0/e/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: token, batch: [payload] }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => undefined)
    await schedule(send)
  } catch {
    // Reporting must never mask the real error response.
  }
}
