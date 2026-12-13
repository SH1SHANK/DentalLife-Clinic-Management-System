import { decodeBase64, encodeBase64 } from "@std/encoding/base64"
import { OAuth2Client } from "google-auth-library"
import { z } from "zod"
import {
  configuredClinicGoogleEmail,
  logEvent,
  redirect,
  requiredEnv,
  serviceClient,
} from "./clinic-edge.ts"

type Admin = ReturnType<typeof serviceClient>
const calendarScope = "https://www.googleapis.com/auth/calendar.events"
const eventsUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
const encoder = new TextEncoder()

export async function hashState(state: string): Promise<string> {
  return encodeBase64(await crypto.subtle.digest("SHA-256", encoder.encode(state)))
}

function tokenKey(usage: "encrypt" | "decrypt") {
  const key = decodeBase64(requiredEnv("GOOGLE_TOKEN_ENCRYPTION_KEY"))
  if (key.length !== 32) throw new Error("Invalid Google token encryption key.")
  return crypto.subtle.importKey("raw", key, "AES-GCM", false, [usage])
}

export async function encryptRefreshToken(token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, await tokenKey("encrypt"), encoder.encode(token),
  )
  return { encrypted: encodeBase64(encrypted), iv: encodeBase64(iv) }
}

export async function decryptRefreshToken(encrypted: string, iv: string): Promise<string> {
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBase64(iv) }, await tokenKey("decrypt"), decodeBase64(encrypted),
  )
  return new TextDecoder().decode(bytes)
}

function oauthClient() {
  return new OAuth2Client({
    clientId: requiredEnv("GOOGLE_CLIENT_ID"),
    clientSecret: requiredEnv("GOOGLE_CLIENT_SECRET"),
    redirectUri: requiredEnv("GOOGLE_REDIRECT_URI"),
    transporterOptions: { timeout: 15_000 },
  })
}

export async function connect(admin: Admin, userId: string) {
  const state = crypto.randomUUID() + crypto.randomUUID()
  const url = oauthClient().generateAuthUrl({
    access_type: "offline",
    scope: [calendarScope, "openid", "email"],
    prompt: "consent",
    login_hint: configuredClinicGoogleEmail(),
    state,
  })
  const { error } = await admin.rpc("create_google_calendar_oauth_state", {
    p_state_hash: await hashState(state), p_user_id: userId,
  })
  if (error) throw error
  return url
}

// Keep the token out of URLs, including on best-effort revocation.
async function revoke(token: string) {
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!response?.ok) logEvent("warn", "google_calendar_revocation_failed")
}

export async function callback(request: Request) {
  if (request.method !== "GET") return new Response(null, { status: 405 })
  const params = new URL(request.url).searchParams
  const state = params.get("state")
  if (!state) return redirect("/settings?google_calendar=invalid_state")
  try {
    const admin = serviceClient()
    const stateHash = await hashState(state)
    const { data: valid, error } = await admin.rpc("consume_google_calendar_oauth_state", {
      p_state_hash: stateHash,
    })
    if (error) throw error
    if (!valid) return redirect("/settings?google_calendar=invalid_state")
    if (params.has("error")) return redirect("/settings?google_calendar=denied")
    const code = params.get("code")
    if (!code) return redirect("/settings?google_calendar=failed")

    const client = oauthClient()
    const { tokens } = await client.getToken(code)
    if (!tokens.id_token || !tokens.scope?.split(" ").includes(calendarScope)) {
      return redirect("/settings?google_calendar=denied")
    }
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token, audience: requiredEnv("GOOGLE_CLIENT_ID"),
    })
    const identity = ticket.getPayload()
    const email = identity?.email?.toLowerCase()
    if (!identity?.email_verified || email !== configuredClinicGoogleEmail()) {
      const token = tokens.refresh_token ?? tokens.access_token
      if (token) await revoke(token)
      return redirect("/settings?google_calendar=account_mismatch")
    }
    if (!tokens.refresh_token) return redirect("/settings?google_calendar=missing_refresh_token")

    const { encrypted, iv } = await encryptRefreshToken(tokens.refresh_token)
    const { error: storeError } = await admin.rpc("upsert_google_calendar_connection", {
      p_state_hash: stateHash,
      p_account_email: email,
      p_encrypted_refresh_token: encrypted,
      p_token_iv: iv,
    })
    if (storeError) throw storeError
    return redirect("/settings?google_calendar=connected")
  } catch {
    logEvent("error", "google_calendar_callback_failed")
    return redirect("/settings?google_calendar=failed")
  }
}

export async function disconnect(admin: Admin, userId: string) {
  const { data, error } = await admin.rpc("disconnect_google_calendar", { p_actor_id: userId })
  if (error) throw error
  if (data) {
    try {
      await revoke(await decryptRefreshToken(data.encrypted_refresh_token, data.token_iv))
    } catch {
      // The local disconnect already committed; do not invite a repeated deletion.
      logEvent("warn", "google_calendar_revocation_failed")
    }
  }
}

type Invitation = {
  updated_at: string
  started_at: string
  event_id: string
  had_event: boolean
  cancelled: boolean
  start_at: string
  end_at: string
  email: string | null
  sent_at: string | null
  encrypted_refresh_token: string
  token_iv: string
}

const revoked = z.object({ response: z.object({ data: z.object({ error: z.literal("invalid_grant") }) }) })

/** Fixed clinic connection (Phase 12.2): a backend-secret refresh token
 *  replaces the per-connection DB credential when present. No hardcoded
 *  tokens anywhere — the value lives only in Edge secrets. */
export function fixedGoogleConfigured(): boolean {
  return Boolean(Deno.env.get("GOOGLE_REFRESH_TOKEN")?.trim())
}

export function googleConnectionStatus() {
  return { connected: fixedGoogleConfigured() }
}

async function accessToken(admin: Admin, invitation: Invitation) {
  const fixedToken = Deno.env.get("GOOGLE_REFRESH_TOKEN")?.trim()
  const client = oauthClient()
  client.setCredentials({
    refresh_token: fixedToken || await decryptRefreshToken(invitation.encrypted_refresh_token, invitation.token_iv),
  })
  try {
    const { token } = await client.getAccessToken()
    if (!token) throw new Error("No Google access token.")
    return token
  } catch (error) {
    if (!fixedToken && revoked.safeParse(error).success) {
      const { error: updateError } = await admin.rpc("mark_google_calendar_connection_expired", {
        p_token_iv: invitation.token_iv,
      })
      if (updateError) throw updateError
    }
    throw error
  }
}

export function buildGoogleEvent({ start_at, end_at, email }: Pick<Invitation, "start_at" | "end_at" | "email">) {
  return {
    summary: "Dental appointment",
    description: "Appointment at DentalLife Clinic.",
    start: { dateTime: start_at, timeZone: "Asia/Kolkata" },
    end: { dateTime: end_at, timeZone: "Asia/Kolkata" },
    attendees: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? [{ email }] : [],
    guestsCanInviteOthers: false,
    guestsCanSeeOtherGuests: false,
    visibility: "private",
  }
}

type GoogleEvent = {
  status: string
  etag: string
  summary?: string
  description?: string
  start?: { dateTime?: string }
  end?: { dateTime?: string }
  attendees?: { email: string }[]
}

async function getEvent(url: string, authorization: string): Promise<GoogleEvent | null> {
  const fields = "etag,status,summary,description,start(dateTime),end(dateTime),attendees(email)"
  const response = await fetch(`${url}?fields=${fields}`, {
    headers: { authorization }, signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) return null
  if (response.status === 410) return { status: "cancelled", etag: "" }
  if (!response.ok) throw new Error("Google Calendar lookup failed.")
  return await response.json()
}

// If Google committed but the response or the database write was lost, do not
// ask Google to notify the attendee a second time. Ignore attendee RSVP changes.
function matches(remote: GoogleEvent, event: ReturnType<typeof buildGoogleEvent>) {
  return remote.summary === event.summary && remote.description === event.description &&
    Date.parse(remote.start?.dateTime ?? "") === Date.parse(event.start.dateTime) &&
    Date.parse(remote.end?.dateTime ?? "") === Date.parse(event.end.dateTime) &&
    remote.attendees?.length === 1 &&
    remote.attendees[0].email.toLowerCase() === event.attendees[0].email.toLowerCase()
}

type Outcome = "sent" | "cancelled" | "not_sent" | "failed" | "busy" | "stale"

export async function invite(admin: Admin, id: string, updatedAt: string): Promise<Outcome> {
  const { data, error } = await admin.rpc("begin_google_invitation", {
    p_appointment_id: id, p_updated_at: updatedAt, p_account: configuredClinicGoogleEmail(),
  })
  if (error) throw error
  if (data.status !== "pending") return data.status
  const invitation: Invitation = data
  const event = buildGoogleEvent(invitation)
  const remove = invitation.cancelled || !event.attendees.length
  let version = invitation.updated_at
  let inFlight = false

  async function finish(status: "sent" | "cancelled" | "not_sent" | "failed") {
    const { data: saved, error } = await admin.from("appointments").update({
      invitation_status: status,
      invitation_error: status === "failed"
        ? inFlight ? "Google did not confirm the request. Retry in a minute." : "Check the Google Calendar connection and retry."
        : null,
      invitation_started_at: inFlight ? invitation.started_at : null,
      invitation_sent_at: status === "sent" ? new Date().toISOString()
        : status === "cancelled" ? invitation.sent_at : null,
      ...(status === "not_sent" ? { google_event_id: null, invitation_account: null } : {}),
    }).eq("id", id).eq("updated_at", version).select("id").maybeSingle()
    if (error) throw error
    return saved ? status : "stale" as const
  }

  try {
    const authorization = `Bearer ${await accessToken(admin, invitation)}`
    let eventId = invitation.event_id
    const url = `${eventsUrl}/${encodeURIComponent(eventId)}`
    let remote = invitation.had_event ? await getEvent(url, authorization) : null
    if (remove && (!remote || remote.status === "cancelled")) {
      return finish(invitation.cancelled ? "cancelled" : "not_sent")
    }
    if (remote?.status === "cancelled") {
      // A reinstated appointment cannot reuse a Google tombstone. Persist the
      // replacement before making the first request with its new ID.
      eventId = crypto.randomUUID().replaceAll("-", "")
      const { data: row, error } = await admin.from("appointments").update({ google_event_id: eventId })
        .eq("id", id).eq("updated_at", version).select("updated_at").maybeSingle()
      if (error) throw error
      if (!row) return "stale"
      version = row.updated_at
      remote = null
    }
    if (!remove && remote && matches(remote, event)) return finish("sent")
    if (remote && !remote.etag) return finish("failed")

    // Recheck after the slow OAuth/GET calls. A newer save invalidates this
    // snapshot. The reservation outlasts the bounded write; If-Match also
    // prevents an older update/delete overwriting a newer remote change.
    const { data: current, error: readError } = await admin.from("appointments").select("id")
      .eq("id", id).eq("updated_at", version).maybeSingle()
    if (readError) throw readError
    if (!current) return "stale"
    if (Date.now() - Date.parse(invitation.started_at) > 50_000) return finish("failed")
    inFlight = true
    const response = await fetch(`${remote ? url : eventsUrl}?sendUpdates=all`, {
      method: remove ? "DELETE" : remote ? "PUT" : "POST",
      headers: {
        authorization,
        "Content-Type": "application/json",
        ...(remote ? { "If-Match": remote.etag } : {}),
      },
      body: remove ? undefined : JSON.stringify(remote ? event : { id: eventId, ...event }),
      signal: AbortSignal.timeout(15_000),
    })
    inFlight = false
    if (!response.ok && !(remove && (response.status === 404 || response.status === 410))) {
      logEvent("warn", "google_calendar_write_failed", { status: response.status })
      return finish("failed")
    }
    return finish(invitation.cancelled ? "cancelled" : remove ? "not_sent" : "sent")
  } catch {
    logEvent("warn", "google_calendar_invitation_failed")
    return finish("failed")
  }
}
