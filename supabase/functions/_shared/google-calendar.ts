import { createClient, type User } from "npm:@supabase/supabase-js@2";

export const CLINIC_GOOGLE_EMAIL = "cloud.dentallife@gmail.com";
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

export function serviceClient() {
  return createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

export function appUrl(path: string): string {
  const configured = new URL(requiredEnv("DENTALLIFE_APP_URL"));
  const isLocal = configured.hostname === "localhost" ||
    configured.hostname === "127.0.0.1";
  if (configured.protocol !== "https:" && !isLocal) {
    throw new Error("DENTALLIFE_APP_URL must use HTTPS outside localhost");
  }
  return new URL(path, configured).toString();
}

export function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin");
  const configured = new URL(requiredEnv("DENTALLIFE_APP_URL")).origin;
  return {
    "Access-Control-Allow-Origin": origin === configured
      ? configured
      : configured,
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-worker-secret",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function json(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(request), "Content-Type": "application/json" },
  });
}

export function redirect(path: string): Response {
  return Response.redirect(appUrl(path), 302);
}

export type ClinicRole = "super_admin" | "admin" | "staff";
const SINGLE_CLINIC_ID = "00000000-0000-0000-0000-000000000001";

export async function requireClinicMember(
  request: Request,
  requiredRoles?: ClinicRole[],
): Promise<{
  user: User;
  role: ClinicRole;
  clinicId: string;
  admin: ReturnType<typeof serviceClient>;
}> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication required");
  }
  const token = authorization.slice(7);
  const client = createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_ANON_KEY"),
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    throw new Error("Authentication required");
  }

  const admin = serviceClient();
  const { data: member, error: memberError } = await admin
    .from("users")
    .select("id, role, status")
    .eq("id", data.user.id)
    .maybeSingle();

  if (memberError || !member) {
    throw new Error("Authorized clinic membership required");
  }
  if (member.status !== "active") {
    throw new Error("Account has been deactivated");
  }
  if (
    requiredRoles &&
    !requiredRoles.includes(member.role as ClinicRole)
  ) {
    throw new Error(
      requiredRoles.length === 1 && requiredRoles[0] === "super_admin"
        ? "Super Admin access required"
        : "Administrator access required",
    );
  }

  return {
    user: data.user,
    role: member.role as ClinicRole,
    clinicId: SINGLE_CLINIC_ID,
    admin,
  };
}

export async function requireClinicAdmin(request: Request) {
  return await requireClinicMember(request, ["super_admin", "admin"]);
}

export async function requireSuperAdmin(request: Request) {
  return await requireClinicMember(request, ["super_admin"]);
}

export const requireDentist = requireClinicAdmin;

export function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export async function hashState(state: string): Promise<string> {
  return base64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state)),
    ),
  );
}

export async function encryptRefreshToken(
  token: string,
): Promise<{ encrypted: string; iv: string }> {
  const keyBytes = fromBase64(requiredEnv("GOOGLE_TOKEN_ENCRYPTION_KEY"));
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
  return { encrypted: base64(new Uint8Array(encrypted)), iv: base64(iv) };
}

export async function decryptRefreshToken(
  encrypted: string,
  ivValue: string,
): Promise<string> {
  const keyBytes = fromBase64(requiredEnv("GOOGLE_TOKEN_ENCRYPTION_KEY"));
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
    { name: "AES-GCM", iv: asArrayBuffer(fromBase64(ivValue)) },
    key,
    asArrayBuffer(fromBase64(encrypted)),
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
    login_hint: CLINIC_GOOGLE_EMAIL,
  }).toString();
  return url.toString();
}

export async function getAccessToken(
  admin: ReturnType<typeof serviceClient>,
): Promise<string> {
  const { data: connection, error } = await admin
    .from("google_calendar_connections")
    .select("encrypted_refresh_token, token_iv, status")
    .eq("id", 1)
    .maybeSingle();
  if (error || !connection || connection.status !== "connected") {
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
    await admin.from("google_calendar_connections").update({
      status: "expired",
      last_error: "Google authorization expired or was revoked.",
    }).eq("id", 1);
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

export function retryDelaySeconds(attempts: number): number {
  return Math.min(3600, 15 * 2 ** Math.max(0, attempts - 1));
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
