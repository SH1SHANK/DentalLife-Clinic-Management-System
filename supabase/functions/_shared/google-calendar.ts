import { decodeBase64, encodeBase64 } from "@std/encoding/base64"
import {
  configuredClinicGoogleEmail,
  requiredEnv,
  serviceClient,
} from "./clinic-edge.ts";

export const CALENDAR_TIME_ZONE = "Asia/Kolkata";
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_API = "https://www.googleapis.com/calendar/v3";

export type AppointmentForGoogle = {
  id: string;
  patient_id: string;
  start_at: string;
  end_at: string;
  status: string;
  google_event_id: string | null;
  google_calendar_id: string | null;
  google_sync_revision: number;
  patients: { full_name: string; op_number: string; email: string | null } | {
    full_name: string;
    op_number: string;
    email: string | null;
  }[] | null;
};

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export async function hashState(state: string): Promise<string> {
  return encodeBase64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state)),
    ),
  );
}

export async function encryptRefreshToken(
  token: string,
): Promise<{ encrypted: string; iv: string }> {
  const keyBytes = decodeBase64(requiredEnv("GOOGLE_TOKEN_ENCRYPTION_KEY"));
  if (keyBytes.length !== 32) {
    throw new Error(
      "GOOGLE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key",
    );
  }
  const key = await crypto.subtle.importKey(
    "raw",
    asArrayBuffer(keyBytes),
    "AES-GCM",
    false,
    [
      "encrypt",
    ],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(token),
  );
  return {
    encrypted: encodeBase64(new Uint8Array(encrypted)),
    iv: encodeBase64(iv),
  };
}

export async function decryptRefreshToken(
  encrypted: string,
  ivValue: string,
): Promise<string> {
  const keyBytes = decodeBase64(requiredEnv("GOOGLE_TOKEN_ENCRYPTION_KEY"));
  if (keyBytes.length !== 32) {
    throw new Error(
      "GOOGLE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key",
    );
  }
  const key = await crypto.subtle.importKey(
    "raw",
    asArrayBuffer(keyBytes),
    "AES-GCM",
    false,
    [
      "decrypt",
    ],
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: asArrayBuffer(decodeBase64(ivValue)) },
    key,
    asArrayBuffer(decodeBase64(encrypted)),
  );
  return new TextDecoder().decode(decrypted);
}

export function googleAuthorizationUrl(state: string): string {
  const url = new URL(GOOGLE_AUTH);
  url.search = new URLSearchParams({
    client_id: requiredEnv("GOOGLE_CLIENT_ID"),
    redirect_uri: requiredEnv("GOOGLE_REDIRECT_URI"),
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events openid email",
    access_type: "offline",
    prompt: "consent",
    state,
    login_hint: configuredClinicGoogleEmail(),
  }).toString();
  return url.toString();
}

export async function getAccessToken(
  admin: ReturnType<typeof serviceClient>,
): Promise<string> {
  const { data: rows, error } = await admin.rpc(
    "get_google_calendar_connection",
    { p_include_secret: true },
  );
  const connection = Array.isArray(rows) ? rows[0] : rows;
  if (
    error ||
    !connection ||
    connection.status !== "connected" ||
    !connection.encrypted_refresh_token ||
    !connection.token_iv
  ) {
    throw new Error("Google Calendar is not connected");
  }

  const refreshToken = await decryptRefreshToken(
    connection.encrypted_refresh_token,
    connection.token_iv,
  );
  const response = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requiredEnv("GOOGLE_CLIENT_ID"),
      client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json().catch(() => ({})) as {
    access_token?: string;
    error?: string;
  };
  if (response.status === 400 && result.error === "invalid_grant") {
    await admin.rpc("mark_google_calendar_connection_expired", {
      p_error: "Google authorization expired or was revoked.",
    });
    throw new Error("Google authorization expired or was revoked");
  }
  if (!response.ok || !result.access_token) {
    throw new Error(`Google token refresh failed (${response.status})`);
  }
  return result.access_token;
}

export function patientFor(appointment: AppointmentForGoogle) {
  return Array.isArray(appointment.patients)
    ? appointment.patients[0]
    : appointment.patients;
}

export function buildGoogleEvent(appointment: AppointmentForGoogle) {
  const email = patientFor(appointment)?.email?.trim() ?? "";
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  return {
    id: appointment.id.replaceAll("-", "").toLowerCase(),
    summary: "Dental appointment",
    description: "Appointment at DentalLife Clinic.",
    start: { dateTime: appointment.start_at, timeZone: CALENDAR_TIME_ZONE },
    end: { dateTime: appointment.end_at, timeZone: CALENDAR_TIME_ZONE },
    attendees: validEmail ? [{ email }] : [],
    guestsCanSeeOtherGuests: false,
    reminders: {
      useDefault: false,
      overrides: [
        { method: "email", minutes: 1440 },
        { method: "popup", minutes: 120 },
      ],
    },
  };
}

export function isTransientGoogleFailure(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export function retryDelaySeconds(attempts: number, jitterRatio = 0): number {
  const base = Math.min(3600, 15 * 2 ** Math.max(0, attempts - 1));
  const jitter = Math.round(base * Math.max(0, Math.min(0.25, jitterRatio)));
  return Math.min(3600, base + jitter);
}

async function calendarRequest(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return await fetch(`${GOOGLE_API}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

export async function getGoogleEvent(
  accessToken: string,
  appointment: Pick<AppointmentForGoogle, "id" | "google_event_id" | "google_calendar_id">,
): Promise<Record<string, unknown> | null> {
  const calendarId = encodeURIComponent(
    appointment.google_calendar_id || "primary",
  );
  const eventId = appointment.google_event_id ||
    appointment.id.replaceAll("-", "").toLowerCase();
  const response = await calendarRequest(
    accessToken,
    `/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`,
    { method: "GET" },
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Google Calendar lookup failed (${response.status})`);
  }
  return await response.json() as Record<string, unknown>;
}

export async function upsertGoogleEvent(
  accessToken: string,
  appointment: AppointmentForGoogle,
): Promise<void> {
  const calendarId = encodeURIComponent(
    appointment.google_calendar_id || "primary",
  );
  const eventId = appointment.google_event_id ||
    appointment.id.replaceAll("-", "").toLowerCase();
  const url = `/calendars/${calendarId}/events`;
  const event = buildGoogleEvent(appointment);
  const body = JSON.stringify({ ...event, id: undefined });

  if (appointment.google_event_id) {
    const update = await calendarRequest(
      accessToken,
      `${url}/${encodeURIComponent(eventId)}?sendUpdates=all`,
      { method: "PATCH", body },
    );
    if (update.ok) return;
    if (update.status !== 404) {
      throw new Error(`Google Calendar update failed (${update.status})`);
    }
  }

  const insert = await calendarRequest(accessToken, `${url}?sendUpdates=all`, {
    method: "POST",
    body: JSON.stringify(event),
  });
  if (insert.ok) return;
  if (insert.status === 409) {
    const update = await calendarRequest(
      accessToken,
      `${url}/${encodeURIComponent(event.id)}?sendUpdates=all`,
      { method: "PATCH", body },
    );
    if (update.ok) return;
    throw new Error(`Google Calendar update failed (${update.status})`);
  }
  throw new Error(`Google Calendar create failed (${insert.status})`);
}

export async function deleteGoogleEvent(
  accessToken: string,
  appointment: AppointmentForGoogle,
): Promise<void> {
  const calendarId = encodeURIComponent(
    appointment.google_calendar_id || "primary",
  );
  const eventId = appointment.google_event_id ||
    appointment.id.replaceAll("-", "").toLowerCase();
  const response = await calendarRequest(
    accessToken,
    `/calendars/${calendarId}/events/${
      encodeURIComponent(eventId)
    }?sendUpdates=all`,
    { method: "DELETE" },
  );
  if (!response.ok && response.status !== 404) {
    throw new Error(`Google Calendar cancellation failed (${response.status})`);
  }
}

export function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : "Google Calendar synchronization failed";
  return message.replace(/https?:\/\/\S+/g, "Google Calendar").slice(0, 240);
}
