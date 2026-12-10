/**
 * Core HTTP utilities with correlation ID support.
 *
 * All Edge Functions should use these utilities for consistent request handling.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-request-id, x-retry-count, traceparent, tracestate, baggage, x-worker-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  Vary: "Origin",
} as const;

const DEV_ORIGIN_PATTERNS = [
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
];

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    const loopbackHttp =
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    if (url.protocol !== "https:" && !loopbackHttp) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function configuredOrigins(): string[] {
  const origins = new Set<string>();
  const appUrl = Deno.env.get("DENTALLIFE_APP_URL");
  if (appUrl) {
    const origin = normalizeOrigin(appUrl);
    if (origin) origins.add(origin);
  }
  const extra = Deno.env.get("DENTALLIFE_ALLOWED_ORIGINS") ?? "";
  for (const entry of extra.split(",")) {
    const value = entry.trim();
    if (!value) continue;
    const origin = normalizeOrigin(value);
    if (origin) origins.add(origin);
  }
  return [...origins];
}

/**
 * Generates CORS headers for a request.
 */
export function corsHeaders(request: Request): HeadersInit {
  const allowed = configuredOrigins();
  const origin = request.headers.get("origin");
  const isDevOrigin =
    origin !== null &&
    DEV_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
  return {
    ...CORS_HEADERS,
    "Access-Control-Allow-Origin":
      origin && (allowed.includes(origin) || isDevOrigin)
        ? origin
        : (allowed[0] ?? ""),
  };
}

/**
 * Handles CORS preflight requests.
 *
 * Returns a Response if the request is an OPTIONS preflight, null otherwise.
 * Must be checked before any other request handling.
 */
export function preflight(request: Request): Response | null {
  return request.method === "OPTIONS"
    ? new Response("ok", { headers: corsHeaders(request) })
    : null;
}

/**
 * Extracts or generates a correlation ID for request tracing.
 *
 * Uses x-request-id header if present, otherwise generates a new UUID.
 */
export function getRequestId(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

/**
 * Creates a JSON response with CORS headers and correlation ID.
 */
export function json(
  request: Request,
  body: unknown,
  status = 200,
  requestId?: string,
): Response {
  const id = requestId ?? getRequestId(request);
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "Content-Type": "application/json",
      "X-Request-ID": id,
    },
  });
}

/**
 * Creates a redirect response with CORS headers.
 */
export function redirect(path: string, request?: Request): Response {
  const appUrl = Deno.env.get("DENTALLIFE_APP_URL");
  if (!appUrl) {
    throw new Error("DENTALLIFE_APP_URL not configured");
  }
  const url = new URL(path, appUrl);
  const headers: HeadersInit = {
    Location: url.toString(),
  };
  if (request) {
    Object.assign(headers, corsHeaders(request));
  }
  return new Response(null, { status: 302, headers });
}
