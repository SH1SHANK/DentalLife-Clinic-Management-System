/**
 * PostHog capture for Supabase Edge Functions (Deno).
 *
 * There is no supported PostHog Deno SDK, and the Node SDK is not
 * appropriate for the Edge isolate, so this is a small REST adapter
 * against the ingestion API (`POST /i/v0/e/`) — no dependencies, no
 * import-map entries. It follows the same defensive contract as
 * the retired Sentry Edge module:
 * dynamically defensive, never throws, and a missing token simply
 * leaves capture disabled (functions behave exactly as before).
 *
 * Privacy: messages/stacks pass through the same phone/email/OP
 * scrubbers plus URL collapsing; no request
 * headers, bodies, or clinical payloads are ever attached. The
 * distinct id is a per-isolate random UUID (anonymous, rotates with
 * the isolate); the raw client IP is not sent by this adapter (the
 * platform still sees it as transport metadata).
 */

const PHONE_PATTERN = /\+?\d[\d\s-]{8,}\d/g
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.]+/g
const OP_PATTERN = /\b\d{4}-\d{4}\b/g
const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._-]{10,}/gi
const URL_PATTERN = /https?:\/\/\S+/g
const FUNCTION_SLUG_PATTERN = /^\/functions\/v1\/([a-z0-9-]+)/i

const isolateDistinctId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `edge-${Date.now()}`

function scrub(value: string): string {
  // Identifiers/tokens first (see browser scrubber parity note).
  return value
    .replace(UUID_PATTERN, "[id]")
    .replace(JWT_PATTERN, "[token]")
    .replace(BEARER_PATTERN, "Bearer [token]")
    .replace(EMAIL_PATTERN, "[email]")
    .replace(PHONE_PATTERN, "[phone]")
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
  properties: Record<string, unknown>
}

export interface EdgeExceptionFrame {
  filename: string
  function: string
  lineno: number
  colno: number
}

const STACK_FRAME_PATTERN =
  /^\s*at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/

/**
 * Best-effort V8 stack parser: `at fn (path:line:col)` lines become
 * frames with the URL origin stripped (paths stay for readability;
 * there are no source maps for Edge functions to symbolicate
 * against). Unparseable lines are skipped.
 */
export function parseEdgeStackFrames(stack: string): EdgeExceptionFrame[] {
  const frames: EdgeExceptionFrame[] = []
  for (const line of stack.split("\n")) {
    const match = line.match(STACK_FRAME_PATTERN)
    if (!match) continue
    const [, fn, rawPath, lineno, colno] = match
    const pathOnly = rawPath.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/\s]+/, "")
    frames.push({
      filename: scrub(pathOnly),
      function: scrub(fn ?? "<anonymous>"),
      lineno: Number(lineno),
      colno: Number(colno),
    })
    if (frames.length >= 30) break
  }
  return frames
}

/**
 * Build the sanitized capture payload (pure; unit-tested). Mirrors
 * the metadata the browser SDK attaches in captureException:
 * $exception_list entries with type/value/frames, plus the derived
 * $exception_types/$exception_values lists — events without these
 * are dropped by the error-tracking pipeline.
 */
export function buildEdgeExceptionPayload(
  error: unknown,
  functionSlug: string,
  release: string | undefined,
): EdgeExceptionPayload {
  const rawMessage =
    error instanceof Error ? error.message : String(error ?? "Unknown error")
  const type = error instanceof Error ? error.name : "Error"
  const value = scrub(rawMessage).slice(0, 500) || "Unknown error"
  const stack =
    error instanceof Error && typeof error.stack === "string"
      ? error.stack
      : undefined
  // Parse before scrubbing: scrub's URL collapse would eat the
  // :line:col coordinates the parser needs. Per-field scrubbing
  // happens inside the parser.
  const frames = stack ? parseEdgeStackFrames(stack) : []
  const properties: Record<string, unknown> = {
    $exception_type: type,
    $exception_message: value,
    $exception_types: [type],
    $exception_values: [value],
    $exception_list: [{ type, value, stack_trace: { frames } }],
    source: "edge",
    edge_function: functionSlug,
  }
  if (stack) {
    properties.$exception_stack_trace = scrub(stack).slice(0, 8000)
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
 * Capture a structured custom event (e.g. support status
 * transitions) via the ingestion REST API. Properties are the
 * caller's responsibility — only enum/bucket strings belong here.
 * Never throws; no-ops without a token.
 */
export async function captureEdgeCustomEvent(
  event: string,
  properties: Record<string, string>,
  distinctId = "support-system",
): Promise<void> {
  try {
    const token = Deno.env.get("POSTHOG_PROJECT_TOKEN")?.trim()
    if (!token) return
    const host =
      Deno.env.get("POSTHOG_HOST")?.trim() || "https://us.i.posthog.com"
    const release = Deno.env.get("POSTHOG_RELEASE")?.trim() || undefined
    const send = fetch(`${host.replace(/\/$/, "")}/i/v0/e/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: token,
        batch: [
          {
            event,
            distinct_id: distinctId,
            properties: {
              ...properties,
              source: "edge",
              token,
              ...(release ? { release } : {}),
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => undefined)
    await schedule(send)
  } catch {
    // Reporting must never mask the real error response.
  }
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
    const release = Deno.env.get("POSTHOG_RELEASE")?.trim() || undefined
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
