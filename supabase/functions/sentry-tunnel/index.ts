import {
  corsHeaders,
  json,
  requiredEnv,
  withEdgeHandler,
} from "../_shared/clinic-edge.ts"

/**
 * Sentry envelope tunnel (browser -> here -> Sentry ingest).
 *
 * Same-origin forwarding avoids three failure modes of direct browser
 * ingest: ad-blockers killing *.ingest.sentry.io requests, the ingest
 * host needing a CSP allowance, and SDKs in locked-down networks
 * failing to reach Sentry directly. The envelope's own DSN header is
 * validated against SENTRY_PROJECT_ID so this cannot be used as an
 * open relay to arbitrary Sentry projects from public DSNs; allowed
 * origins are enforced via the shared CORS envelope, and payloads are
 * size-capped. Deployed with verify_jwt=false (envelopes carry the
 * DSN key, not a user JWT); the anon apikey query param satisfies the
 * gateway — it is the public publishable key, safe in client code.
 */

const MAX_ENVELOPE_BYTES = 5 * 1024 * 1024
const INGEST_HOST = "o4512604366831616.ingest.us.sentry.io"

Deno.serve((request) =>
  withEdgeHandler(request, { methods: ["POST"] }, async ({ requestId }) => {
    const origin = request.headers.get("origin")
    const acao = (corsHeaders(request) as Record<string, string>)[
      "Access-Control-Allow-Origin"
    ]
    if (origin && acao !== origin) {
      return json(request, { error: "Origin not allowed." }, 403, requestId)
    }

    const declared = Number(request.headers.get("content-length") ?? "")
    if (Number.isFinite(declared) && declared > MAX_ENVELOPE_BYTES) {
      return json(request, { error: "Envelope too large." }, 413, requestId)
    }
    const body = await request.text()
    // body.length counts UTF-16 code units, not bytes — measure bytes.
    if (new TextEncoder().encode(body).byteLength > MAX_ENVELOPE_BYTES) {
      return json(request, { error: "Envelope too large." }, 413, requestId)
    }

    let projectId: string | undefined
    try {
      const header: unknown = JSON.parse(body.split("\n")[0] ?? "")
      const dsn = (header as { dsn?: unknown })?.dsn
      if (typeof dsn === "string") projectId = dsn.split("/").pop()
    } catch {
      projectId = undefined
    }
    if (!projectId || projectId !== requiredEnv("SENTRY_PROJECT_ID")) {
      return json(request, { error: "Unknown Sentry project." }, 400, requestId)
    }

    const upstream = await fetch(
      `https://${INGEST_HOST}/api/${projectId}/envelope/`,
      {
        method: "POST",
        headers: { "content-type": "application/x-sentry-envelope" },
        body,
      },
    )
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
