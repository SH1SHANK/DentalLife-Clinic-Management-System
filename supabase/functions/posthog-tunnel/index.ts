import {
  corsHeaders,
  json,
  withEdgeHandler,
} from "../_shared/clinic-edge.ts"
import {
  decideTunnelForward,
  extractPayloadTokenFromBytes,
  POSTHOG_INGESTION_HOST,
  tokenFromQueryString,
} from "../_shared/posthog-tunnel.ts"

/**
 * PostHog ingestion tunnel (browser -> here -> PostHog ingest).
 *
 * Why: client-side blockers routinely drop direct POSTs to
 * analytics ingestion domains (verified: ERR_BLOCKED_BY_CLIENT in
 * the verification browser, while same-site requests pass). Routing
 * through our own Supabase origin avoids the blocker, needs no CSP
 * allowance for the ingestion host. The payload's project
 * token is validated against
 * POSTHOG_PROJECT_TOKEN so this cannot be used as an open relay,
 * payloads are size-capped, and nothing is logged. Deployed with
 * verify_jwt=false (the public project token in the body is the
 * credential; the anon apikey query param satisfies the gateway).
 */

const MAX_BODY_BYTES = 1024 * 1024
const FUNCTION_SLUG = "posthog-tunnel"

function upstreamPathFor(request: Request): string {
  const { pathname } = new URL(request.url)
  const marker = `/${FUNCTION_SLUG}`
  const index = pathname.indexOf(marker)
  if (index === -1) return pathname
  const rest = pathname.slice(index + marker.length)
  return rest === "" ? "/" : rest
}

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["GET", "POST"] }, async ({ requestId }) => {
    const origin = request.headers.get("origin")
    const acao = (corsHeaders(request) as Record<string, string>)[
      "Access-Control-Allow-Origin"
    ]
    if (origin && acao !== origin) {
      return json(request, { error: "Origin not allowed." }, 403, requestId)
    }

    const declared = Number(request.headers.get("content-length") ?? "")
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return json(request, { error: "Payload too large." }, 413, requestId)
    }
    // SDK capture bodies may be raw gzipped bytes — read bytes, not
    // text, and forward the original buffer unchanged on accept.
    const bodyBuffer = await request.arrayBuffer()
    const bodyBytes = bodyBuffer.byteLength
    if (bodyBytes > MAX_BODY_BYTES) {
      return json(request, { error: "Payload too large." }, 413, requestId)
    }

    // The logs transport carries the project token as a ?token=
    // query param rather than in the OTLP body; accept either
    // source (the value must still match exactly).
    const bodyToken = request.method === "POST"
      ? await extractPayloadTokenFromBytes(new Uint8Array(bodyBuffer))
      : null
    const decision = decideTunnelForward({
      method: request.method,
      pathname: upstreamPathFor(request),
      bodyBytes,
      token: bodyToken ?? tokenFromQueryString(new URL(request.url).search),
      expectedToken: Deno.env.get("POSTHOG_PROJECT_TOKEN")?.trim(),
    })
    if (decision.action === "reject") {
      return json(request, { error: decision.error }, decision.status, requestId)
    }

    const upstreamUrl = new URL(
      decision.upstreamPath,
      POSTHOG_INGESTION_HOST,
    )
    const query = new URL(request.url).search
    if (query) upstreamUrl.search = query
    // Forward only the headers the SDK ingestion/config calls
    // need (flags authorization, gzip content-encoding, conditional
    // revalidation); everything else (cookies, gateway apikey, …)
    // stays at the tunnel. The body is forwarded byte-identical.
    const FORWARDED_HEADERS: ReadonlySet<string> = new Set([
      "accept",
      "accept-language",
      "authorization",
      "cache-control",
      "content-encoding",
      "content-type",
      "if-modified-since",
      "if-none-match",
      "user-agent",
    ])
    const forwardHeaders = new Headers()
    for (const [key, value] of request.headers) {
      if (FORWARDED_HEADERS.has(key.toLowerCase())) {
        forwardHeaders.set(key, value)
      }
    }
    if (!forwardHeaders.has("content-type")) {
      forwardHeaders.set("content-type", "application/json")
    }
    const upstream = await fetch(upstreamUrl, {
      method: decision.method,
      headers: forwardHeaders,
      body: decision.method === "POST" ? bodyBuffer : undefined,
    })
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...(corsHeaders(request) as Record<string, string>),
        "content-type":
          upstream.headers.get("content-type") ?? "application/json",
      },
    })
  })
)
