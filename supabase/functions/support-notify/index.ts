import { captureEdgeCustomEvent } from "../_shared/posthog.ts"

/**
 * Support-request webhook receiver (DB trigger -> here).
 *
 * The support_requests table trigger POSTs on insert and on status
 * transitions (pg_net). This function:
 * - INSERT: emails the developer via Resend (when configured) —
 *   the request itself is already persisted, so a notification
 *   failure never loses it;
 * - UPDATE (status change): captures a structured
 *   `support_status_changed` analytics event (category + to_status
 *   enums only — never the message).
 *
 * Auth: shared-secret header `x-webhook-secret` (vault-sourced in
 * the DB trigger, matched against the SUPPORT_WEBHOOK_SECRET Edge
 * secret). Deployed with verify_jwt=false because the caller is
 * Postgres, not a user session. Fail-closed: an absent/mismatched
 * secret returns 401; with valid auth but no mail keys configured
 * it returns 200 {ok:true, notified:false} — triage continues in
 * the Supabase dashboard either way.
 *
 * Private support content stays in Supabase: messages are emailed
 * only to the developer address, never to analytics or GitHub.
 */

const SUPPORT_CATEGORIES = ["bug", "how_to", "feature_request", "other"] as const
const SUPPORT_STATUSES = ["new", "acknowledged", "resolved"] as const

type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]
type SupportStatus = (typeof SUPPORT_STATUSES)[number]

interface SupportRecord {
  id?: unknown
  category?: unknown
  message?: unknown
  status?: unknown
  created_at?: unknown
  staff_id?: unknown
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  })
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function notifyByEmail(record: SupportRecord, category: string): Promise<boolean> {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim()
  const to = Deno.env.get("SUPPORT_NOTIFY_EMAIL")?.trim()
  if (!apiKey || !to) return false
  const from = Deno.env.get("SUPPORT_FROM_EMAIL")?.trim() || "onboarding@resend.dev"
  const message =
    typeof record.message === "string" ? record.message.slice(0, 2000) : ""
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `[DentalLife Support] ${category} request`,
        text: [
          `New ${category} support request in DentalLife.`,
          "",
          message,
          "",
          `Id: ${String(record.id ?? "")}`,
          `Created: ${String(record.created_at ?? "")}`,
          "Triage in the Supabase dashboard (support_requests table).",
          "Please do not reply with patient information.",
        ].join("\n"),
      }),
      signal: AbortSignal.timeout(5000),
    })
    return res.ok
  } catch {
    return false
  }
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405)
  }
  const expected = Deno.env.get("SUPPORT_WEBHOOK_SECRET")?.trim()
  const provided = request.headers.get("x-webhook-secret")
  if (!expected || !provided || !timingSafeEqual(provided, expected)) {
    return json({ error: "Invalid webhook secret." }, 401)
  }

  let payload: { type?: unknown; record?: SupportRecord }
  try {
    payload = await request.json()
  } catch {
    return json({ error: "Invalid JSON." }, 400)
  }
  const record = payload?.record
  if (!record || typeof record.id !== "string" || typeof record.category !== "string") {
    return json({ error: "Invalid payload." }, 400)
  }
  const category = record.category as SupportCategory
  if (!(SUPPORT_CATEGORIES as readonly string[]).includes(category)) {
    return json({ error: "Unknown category." }, 400)
  }

  if (payload.type === "INSERT") {
    const configured = Boolean(
      Deno.env.get("RESEND_API_KEY")?.trim() &&
        Deno.env.get("SUPPORT_NOTIFY_EMAIL")?.trim(),
    )
    const notified = configured ? await notifyByEmail(record, category) : false
    await captureEdgeCustomEvent("support_notification", {
      operation: "support.notify",
      outcome: !configured ? "not_configured" : notified ? "notified" : "failed",
    })
    return json({ ok: true, notified })
  }
  if (payload.type === "UPDATE") {
    const status = record.status
    if (typeof status === "string" && (SUPPORT_STATUSES as readonly string[]).includes(status)) {
      await captureEdgeCustomEvent("support_status_changed", {
        category,
        to_status: status as SupportStatus,
      })
    }
    return json({ ok: true })
  }
  return json({ error: "Unknown event type." }, 400)
})
