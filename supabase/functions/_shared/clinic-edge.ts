import { createClient, type User } from "@supabase/supabase-js"
import { authenticateWorker, type WorkerCredentials } from "./workers/auth.ts"

export const CLINIC_GOOGLE_EMAIL = "cloud.dentallife@gmail.com"
export const SINGLE_CLINIC_ID = "00000000-0000-0000-0000-000000000001"

export function configuredClinicGoogleEmail(): string {
  return (
    Deno.env.get("GOOGLE_CALENDAR_ACCOUNT_EMAIL")?.trim().toLowerCase() ||
    CLINIC_GOOGLE_EMAIL
  )
}

export type ClinicRole = "super_admin" | "admin" | "staff"

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing server configuration: ${name}`)
  return value
}

export function serviceClient() {
  return createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )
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

export function corsHeaders(request: Request): HeadersInit {
  const allowed = configuredOrigins()
  const origin = request.headers.get("origin")
  const isDevOrigin =
    origin !== null &&
    DEV_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin))
  return {
    "Access-Control-Allow-Origin":
      origin && (allowed.includes(origin) || isDevOrigin)
        ? origin
        : (allowed[0] ?? ""),
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-request-id, x-retry-count, traceparent, tracestate, baggage, x-worker-secret",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  }
}

export function getRequestId(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID()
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
      "X-Request-ID": id,
    },
  })
}

export function redirect(path: string): Response {
  return Response.redirect(appUrl(path), 302)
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

export function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt))
}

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
  if (message.includes("queue unavailable")) return "queue_unavailable"
  if (message.includes("google") || message.includes("fetch")) return "transient_external"
  return "internal_error"
}

export async function recordTelemetry(
  admin: ReturnType<typeof serviceClient>,
  entry: {
    component: string
    event: string
    severity: "info" | "warn" | "error"
    requestId?: string
    outcome?: string
    durationMs?: number
    errorClass?: string
    metrics?: Record<string, unknown>
  },
): Promise<void> {
  try {
    await admin.rpc("record_worker_telemetry", {
      p_component: entry.component,
      p_event: entry.event,
      p_severity: entry.severity,
      p_request_id: entry.requestId ?? null,
      p_outcome: entry.outcome ?? null,
      p_duration_ms: entry.durationMs ?? null,
      p_error_class: entry.errorClass ?? null,
      p_metrics: entry.metrics ?? {},
    })
  } catch {
    // Telemetry is best-effort and must never fail primary operations.
  }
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
  clinicId: string
  admin: ReturnType<typeof serviceClient>
}> {
  const authorization = request.headers.get("authorization")
  if (!authorization?.startsWith("Bearer ")) {
    throw new ClinicAuthError("Authentication required", 401)
  }
  const token = authorization.slice(7)
  const client = createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_ANON_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) {
    throw new ClinicAuthError("Authentication required", 401)
  }

  const admin = serviceClient()
  const { data: member, error: memberError } = await admin
    .from("clinic_members")
    .select("user_id, role, status")
    .eq("user_id", data.user.id)
    .eq("clinic_id", SINGLE_CLINIC_ID)
    .maybeSingle()

  if (memberError || !member) {
    throw new ClinicAuthError("Authorized clinic membership required", 403)
  }
  if (member.status !== "active") {
    throw new ClinicAuthError("Account has been deactivated", 403)
  }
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
    clinicId: SINGLE_CLINIC_ID,
    admin,
  }
}

export function requireClinicAdmin(request: Request) {
  return requireClinicMember(request, ["super_admin", "admin"])
}

export function requireSuperAdmin(request: Request) {
  return requireClinicMember(request, ["super_admin"])
}

export interface EdgeRequestContext {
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
    return options.onError
      ? options.onError(request, error, requestId)
      : authErrorResponse(request, error, "Request failed.", requestId)
  }
}

/**
 * Shared worker request envelope: enforces POST, constant-time worker secret
 * authentication, service-role client setup, and failure telemetry.
 */
export async function withWorkerHandler(
  request: Request,
  options: {
    credentials: WorkerCredentials
    component: string
    failedEvent: string
    failedMessage: string
  },
  handler: (
    ctx: EdgeRequestContext & { admin: ReturnType<typeof serviceClient> },
  ) => Promise<Response>,
): Promise<Response> {
  return withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId, startedAt }) => {
    if (!authenticateWorker(request, options.credentials)) {
      let path = "/"
      try {
        path = new URL(request.url).pathname
      } catch {
        path = "/"
      }
      logEvent("warn", "worker_unauthorized", {
        outcome: "unauthorized",
        path,
      }, requestId)
      return json(request, { error: "Unauthorized" }, 401, requestId)
    }

    const admin = serviceClient()
    try {
      return await handler({ request, requestId, startedAt, admin })
    } catch (error) {
      const durationMs = elapsedMs(startedAt)
      const errorClass = sanitizeErrorClass(error)
      logEvent("error", options.failedEvent, {
        outcome: "failed",
        error_class: errorClass,
        duration_ms: durationMs,
      }, requestId)
      await recordTelemetry(admin, {
        component: options.component,
        event: options.failedEvent,
        severity: "error",
        requestId,
        outcome: "failed",
        durationMs,
        errorClass,
      })
      return json(request, { error: options.failedMessage }, 500, requestId)
    }
  })
}
