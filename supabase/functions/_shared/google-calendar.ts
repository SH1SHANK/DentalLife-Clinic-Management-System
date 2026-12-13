import { OAuth2Client } from "google-auth-library"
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
function oauthClient() {
  return new OAuth2Client({
    clientId: requiredEnv("GOOGLE_CLIENT_ID"),
    clientSecret: requiredEnv("GOOGLE_CLIENT_SECRET"),
    transporterOptions: { timeout: 15_000 },
  })
}

export function googleConnectionStatus() {
  return { connected: Boolean(Deno.env.get("GOOGLE_REFRESH_TOKEN")?.trim()) }
}

async function accessToken() {
  const client = oauthClient()
  client.setCredentials({ refresh_token: requiredEnv("GOOGLE_REFRESH_TOKEN") })
  const { token } = await client.getAccessToken()
  if (!token) throw new Error("No Google access token.")
  return token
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
    const authorization = `Bearer ${await accessToken()}`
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
