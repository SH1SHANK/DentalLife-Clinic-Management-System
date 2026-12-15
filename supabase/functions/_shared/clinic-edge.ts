import { createClient, type User } from "@supabase/supabase-js"
import { captureEdgeError, initSentry, instrumentSupabase } from "./sentry.ts"
import { captureEdgeException } from "./posthog.ts"

// Single Sentry init point: every Edge Function imports this shared
// envelope. No-op until the SENTRY_DSN secret is configured.
initSentry()

export function configuredClinicGoogleEmail(): string {
  return requiredEnv("GOOGLE_CALENDAR_ACCOUNT_EMAIL").trim().toLowerCase()
}

type ClinicRole = "super_admin" | "admin" | "staff"

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing server configuration: ${name}`)
  return value
}

export function serviceClient() {
  return instrumentSupabase(createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  ))
}

export function appUrl(path: string): string {
  const configured = new URL(requiredEnv("DENTALLIFE_APP_URL"))
  const isLocal =
    configured.hostname === "localhost" || configured.hostname === "127.0.0.1"
  if (configured.protocol !== "https:" && !isLocal) {
    throw new Error("DENTALLIFE_APP_URL must use HTTPS outside localhost")
  }
  return new URL(path, configured).toString()
}

const DEV_ORIGIN_PATTERNS = [
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
]

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value)
    const loopbackHttp =
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    if (url.protocol !== "https:" && !loopbackHttp) return null
    return url.origin
  } catch {
    return null
  }
}

function configuredOrigins(): string[] {
  const origins = new Set<string>()
  const appUrl = Deno.env.get("DENTALLIFE_APP_URL")
  if (appUrl) {
    const origin = normalizeOrigin(appUrl)
    if (origin) origins.add(origin)
  }
  const extra = Deno.env.get("DENTALLIFE_ALLOWED_ORIGINS") ?? ""
  for (const entry of extra.split(",")) {
    const value = entry.trim()
    if (!value) continue
    const origin = normalizeOrigin(value)
    if (origin) origins.add(origin)
  }
  return [...origins]
}

function isLoopbackAppOrigin(): boolean {
  try {
    const host = new URL(requiredEnv("DENTALLIFE_APP_URL")).hostname
    return host === "localhost" || host === "127.0.0.1" || host === "::1"
  } catch {
    return false
  }
}

export function corsHeaders(request: Request): HeadersInit {
  const allowed = configuredOrigins()
  const origin = request.headers.get("origin")
  // Loopback dev origins are trusted only when the deployment's own app
  // origin is loopback (local development). In production this is false,
  // so no localhost-origin caller is ever echoed.
  const isDevOrigin =
    isLoopbackAppOrigin() &&
    origin !== null &&
    DEV_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin))
  return {
    "Access-Control-Allow-Origin":
      origin && (allowed.includes(origin) || isDevOrigin)
        ? origin
        : (allowed[0] ?? ""),
    // Includes tracing propagation headers (traceparent, baggage,
    // sentry-trace) so instrumented clients can propagate traces to
    // these functions without failing CORS preflight.
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-request-id, x-retry-count, traceparent, tracestate, baggage, sentry-trace",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  }
}

export function getRequestId(request: Request): string {
  const id = request.headers.get("x-request-id")
  return id && /^[a-f0-9-]{36}$/i.test(id) ? id : crypto.randomUUID()
}

export function json(
  request: Request,
  body: unknown,
  status = 200,
  requestId?: string,
): Response {
  const id = requestId ?? getRequestId(request)
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      "X-Request-ID": id,
    },
  })
}

export function preflight(request: Request): Response | null {
  return request.method === "OPTIONS"
    ? new Response("ok", { headers: corsHeaders(request) })
    : null
}

export class ClinicAuthError extends Error {
  status: 401 | 403
  constructor(message: string, status: 401 | 403) {
    super(message)
    this.status = status
  }
}

const SENSITIVE_FIELD =
  /(authorization|apikey|api_key|token|secret|password|email|phone|cookie|credential|diagnosis|complaint|clinical)/i

export function sanitizeErrorClass(error: unknown): string {
  if (error instanceof ClinicAuthError) {
    return error.status === 401 ? "unauthenticated" : "forbidden"
  }
  const message = error instanceof Error
    ? error.message.toLowerCase()
    : typeof error === "object" && error !== null && "message" in error
    ? String((error as { message: unknown }).message).toLowerCase()
    : ""
  if (message.includes("timeout") || message.includes("abort")) return "timeout"
  if (message.includes("expired") || message.includes("revoked") || message.includes("not connected")) {
    return "permanent_auth"
  }
  if (message.includes("storage")) return "storage_error"
  if (message.includes("google") || message.includes("fetch")) return "transient_external"
  return "internal_error"
}

export function logEvent(
  level: "info" | "warn" | "error",
  event: string,
  fields: Record<string, unknown> = {},
  requestId?: string,
): void {
  const redacted: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    redacted[key] = SENSITIVE_FIELD.test(key) ? "[redacted]" : value
  }
  const line = JSON.stringify({
    level,
    event,
    ...(requestId && { request_id: requestId }),
    ...redacted,
  })
  if (level === "error") console.error(line)
  else if (level === "warn") console.warn(line)
  else console.info(line)
}

export function authErrorResponse(
  request: Request,
  error: unknown,
  fallbackMessage = "Request failed.",
  requestId?: string,
): Response {
  const id = requestId ?? getRequestId(request)
  if (error instanceof ClinicAuthError) {
    return json(request, { error: error.message }, error.status, id)
  }
  logEvent("error", "edge_request_failed", {
    outcome: "error",
    error_class: sanitizeErrorClass(error),
    error: error instanceof Error ? error.name : "unknown",
  }, id)
  return json(request, { error: fallbackMessage }, 500, id)
}

export async function requireClinicMember(
  request: Request,
  requiredRoles?: ClinicRole[],
): Promise<{
  user: User
  role: ClinicRole
  admin: ReturnType<typeof serviceClient>
}> {
  const authorization = request.headers.get("authorization")
  if (!authorization?.startsWith("Bearer ")) {
    throw new ClinicAuthError("Authentication required", 401)
  }
  const token = authorization.slice(7)
  const client = instrumentSupabase(createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_ANON_KEY"),
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  ))
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user?.email_confirmed_at) {
    throw new ClinicAuthError("Authentication required", 401)
  }

  // Use the caller's RLS context so bans and staff deactivations take effect
  // even for an access token issued before the restriction.
  const { data: member, error: memberError } = await client
    .from("staff")
    .select("role")
    .eq("id", data.user.id)
    .eq("status", "active")
    .maybeSingle()

  if (memberError) throw memberError
  if (!member) throw new ClinicAuthError("Active staff account required", 403)
  if (requiredRoles && !requiredRoles.includes(member.role as ClinicRole)) {
    throw new ClinicAuthError(
      requiredRoles.length === 1 && requiredRoles[0] === "super_admin"
        ? "Super Admin access required"
        : "Administrator access required",
      403,
    )
  }

  return {
    user: data.user,
    role: member.role as ClinicRole,
    admin: serviceClient(),
  }
}

/**
 * Client carrying the caller's JWT so SECURITY DEFINER RPCs that read
 * auth.uid() / internal.staff_role() evaluate as the calling user (used by
 * clinic-invitations, where role authority must be checked server-side).
 * Pair with requireClinicAdmin/Member for the role gate first.
 */
export function userClient(request: Request) {
  return instrumentSupabase(createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_ANON_KEY"),
    {
      global: { headers: { Authorization: request.headers.get("authorization") ?? "" } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  ))
}

export function requireClinicAdmin(request: Request) {
  return requireClinicMember(request, ["super_admin", "admin"])
}

interface EdgeRequestContext {
  request: Request
  requestId: string
  startedAt: number
}

/**
 * Shared Edge request envelope: handles CORS preflight, request IDs, timing,
 * HTTP method validation, and fallback error responses.
 */
export async function withEdgeHandler(
  request: Request,
  options: {
    methods?: string[]
    onError?: (request: Request, error: unknown, requestId: string) => Response
  },
  handler: (ctx: EdgeRequestContext) => Promise<Response>,
): Promise<Response> {
  const option = preflight(request)
  if (option) return option
  const startedAt = performance.now()
  const requestId = getRequestId(request)
  if (options.methods && !options.methods.includes(request.method)) {
    return json(request, { error: "Method not allowed." }, 405, requestId)
  }
  try {
    return await handler({ request, requestId, startedAt })
  } catch (error) {
    // Expected auth/authorization failures are domain responses, not
    // exceptions worth reporting. Everything else is captured and
    // flushed before responding (the runtime may freeze afterwards).
    if (!(error instanceof ClinicAuthError)) {
      await captureEdgeError(error)
      // PostHog dual-report during the Phase 2 migration (scheduled
      // via waitUntil inside the adapter; never throws).
      void captureEdgeException(error, request)
    }
    return options.onError
      ? options.onError(request, error, requestId)
      : authErrorResponse(request, error, "Request failed.", requestId)
  }
}

