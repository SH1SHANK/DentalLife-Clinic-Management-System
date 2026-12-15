import {
  configuredClinicGoogleEmail,
  logEvent,
  requiredEnv,
  serviceClient,
} from "./clinic-edge.ts"

type Admin = ReturnType<typeof serviceClient>
const eventsUrl = "https://www.googleapis.com/calendar/v3/calendars/primary/events"

/**
 * Fixed clinic Google connection (Phase 12.2): one refresh token in Edge
 * secrets (`GOOGLE_REFRESH_TOKEN`) for the single clinic calendar
 * (`GOOGLE_CALENDAR_ACCOUNT_EMAIL`). No connection table, no OAuth state,
 * no connect/disconnect endpoints — the credential is deployment
 * configuration, rotated by replacing the secret. Staff Google sign-in
 * (Supabase Auth) is a completely separate flow.
 */
/** The stored refresh token was rejected (revoked, Testing-mode 7-day
 *  expiry, or the 100-token-per-client limit). Retrying cannot help;
 *  the owner must run the consent flow again and replace the secret. */
export class GoogleNeedsReauthError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let cachedAccessToken: { value: string; expiresAt: number } | null = null
let cachedStatus: { at: number; value: GoogleConnectionStatus } | null = null

export type GoogleConnectionStatus = {
  connected: boolean
  state: "connected" | "needs_reauth" | "degraded" | "not_configured"
}

async function fetchAccessTokenOnce(): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requiredEnv("GOOGLE_CLIENT_ID"),
      client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
      refresh_token: requiredEnv("GOOGLE_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const payload = (await response.json().catch(() => null)) as {
    access_token?: string
    expires_in?: number
    error?: string
  } | null
  if (!response.ok || !payload?.access_token) {
    if (payload?.error === "invalid_grant") {
      throw new GoogleNeedsReauthError(
        "Google refresh token rejected (invalid_grant).",
      )
    }
    throw new Error(`Google token request failed (${response.status}).`)
  }
  cachedAccessToken = {
    value: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
  }
  return payload.access_token
}

/**
 * Connection status performs a real refresh-token exchange (cached
 * 60s): mere secret presence reported "connected" for dead tokens,
 * and periodic use also keeps the token inside Google's 6-month
 * inactivity revocation window. Access tokens are cached until 60s
 * before expiry so invites do not re-exchange per call.
 */
export async function googleConnectionStatus(): Promise<GoogleConnectionStatus> {
  if (!Deno.env.get("GOOGLE_REFRESH_TOKEN")?.trim()) {
    return { connected: false, state: "not_configured" }
  }
  if (cachedStatus && Date.now() - cachedStatus.at < 60_000) {
    return cachedStatus.value
  }
  let value: GoogleConnectionStatus
  try {
    await accessToken()
    value = { connected: true, state: "connected" }
  } catch (error) {
    value = error instanceof GoogleNeedsReauthError
      ? { connected: false, state: "needs_reauth" }
      : { connected: false, state: "degraded" }
    if (value.state === "needs_reauth") {
      logEvent("warn", "google_needs_reauth")
    }
  }
  cachedStatus = { at: Date.now(), value }
  return value
}

async function accessToken(): Promise<string> {
  if (
    cachedAccessToken &&
    cachedAccessToken.expiresAt > Date.now() + 60_000
  ) {
    return cachedAccessToken.value
  }
  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await fetchAccessTokenOnce()
    } catch (error) {
      lastError = error
      if (error instanceof GoogleNeedsReauthError) throw error
      if (attempt < 2) {
        await sleep(500 * 2 ** attempt + Math.floor(Math.random() * 250))
      }
    }
  }
  throw lastError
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
}

function buildGoogleEvent({ start_at, end_at, email }: Pick<Invitation, "start_at" | "end_at" | "email">) {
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
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(`${url}?fields=${fields}`, {
        headers: { authorization }, signal: AbortSignal.timeout(15_000),
      })
      if (response.status === 404) return null
      if (response.status === 410) return { status: "cancelled", etag: "" }
      if (response.ok) return await response.json()
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        await sleep(500 * 2 ** attempt + Math.floor(Math.random() * 250))
        continue
      }
      throw new Error("Google Calendar lookup failed.")
    } catch (error) {
      if (attempt < 2 && !(error instanceof Error && error.message === "Google Calendar lookup failed.")) {
        await sleep(500 * 2 ** attempt + Math.floor(Math.random() * 250))
        continue
      }
      throw error
    }
  }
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
  let failureMessage: string | null = null

  async function finish(status: "sent" | "cancelled" | "not_sent" | "failed") {
    const { data: saved, error } = await admin.from("appointments").update({
      invitation_status: status,
      invitation_error: status === "failed"
        ? failureMessage ??
          (inFlight ? "Google did not confirm the request. Retry in a minute." : "Check the Google Calendar connection and retry.")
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
    let authorization: string
    try {
      authorization = `Bearer ${await accessToken()}`
    } catch (error) {
      if (error instanceof GoogleNeedsReauthError) {
        failureMessage =
          "Google Calendar needs reconnecting. Run the consent flow again, then retry."
        logEvent("warn", "google_needs_reauth")
      }
      throw error
    }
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
    const writeUrl = `${remote ? url : eventsUrl}?sendUpdates=all`
    const writeInit: RequestInit = {
      method: remove ? "DELETE" : remote ? "PUT" : "POST",
      headers: {
        authorization,
        "Content-Type": "application/json",
        ...(remote ? { "If-Match": remote.etag } : {}),
      },
      body: remove ? undefined : JSON.stringify(remote ? event : { id: eventId, ...event }),
      signal: AbortSignal.timeout(15_000),
    }
    let response = await fetch(writeUrl, writeInit)
    // One bounded retry on transient Google failures. The event id is
    // deterministic per appointment, so a repeated insert cannot
    // duplicate; PUT/DELETE are idempotent by construction.
    if (!remove && (response.status === 429 || response.status >= 500)) {
      await sleep(800 + Math.floor(Math.random() * 400))
      response = await fetch(writeUrl, writeInit)
    }
    inFlight = false
    if (response.status === 401) {
      failureMessage =
        "Google Calendar needs reconnecting. Run the consent flow again, then retry."
      logEvent("warn", "google_needs_reauth")
    }
    if (response.status === 409 && !remote && !remove) {
      // Deterministic id already exists (a prior attempt committed
      // despite the lost response) — the event is in place.
      return finish("sent")
    }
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
