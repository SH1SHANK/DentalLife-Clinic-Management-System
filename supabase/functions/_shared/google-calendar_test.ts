import {
  buildGoogleEvent,
  decryptRefreshToken,
  deleteGoogleEvent,
  encryptRefreshToken,
  googleAuthorizationUrl,
  hashState,
  isTransientGoogleFailure,
  retryDelaySeconds,
  upsertGoogleEvent,
} from "./google-calendar.ts";
import type { AppointmentForGoogle } from "./google-calendar.ts";

const appointment: AppointmentForGoogle = {
  id: "12345678-1234-1234-1234-123456789abc",
  patient_id: "abcdefab-cdef-abcd-efab-cdefabcdefab",
  start_at: "2026-12-08T04:30:00.000Z",
  end_at: "2026-12-08T05:00:00.000Z",
  status: "scheduled",
  google_event_id: null,
  google_calendar_id: null,
  google_sync_revision: 1,
  patients: {
    full_name: "Synthetic Patient",
    op_number: "OP-TEST",
    email: "patient@example.test",
  },
};

Deno.test("Google event payload excludes patient and clinical details", () => {
  const event = buildGoogleEvent(appointment);
  if (event.summary !== "Dental appointment") {
    throw new Error("Unexpected calendar title");
  }
  if (
    event.description.includes("Synthetic Patient") ||
    event.description.includes("OP-TEST")
  ) {
    throw new Error("Patient identifiers leaked into event description");
  }
  if (event.start.timeZone !== "Asia/Kolkata") {
    throw new Error("Calendar timezone was not set");
  }
  if (event.attendees[0]?.email !== "patient@example.test") {
    throw new Error("Patient invitation missing");
  }
  if (
    event.reminders.overrides[0]?.minutes !== 1440 ||
    event.reminders.overrides[1]?.minutes !== 120
  ) {
    throw new Error("Expected reminder intervals missing");
  }
});

Deno.test("invalid or missing email does not become a guest", () => {
  const noEmail = buildGoogleEvent({
    ...appointment,
    patients: {
      full_name: "Synthetic Patient",
      op_number: "OP-TEST",
      email: null,
    },
  });
  const invalidEmail = buildGoogleEvent({
    ...appointment,
    patients: {
      full_name: "Synthetic Patient",
      op_number: "OP-TEST",
      email: "not-an-email",
    },
  });
  if (noEmail.attendees.length || invalidEmail.attendees.length) {
    throw new Error("Invalid invitation was added");
  }
});

Deno.test("refresh token encryption uses authenticated AES-GCM data", async () => {
  Deno.env.set(
    "GOOGLE_TOKEN_ENCRYPTION_KEY",
    btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),
  );
  const cipher = await encryptRefreshToken("synthetic-refresh-token");
  const plain = await decryptRefreshToken(cipher.encrypted, cipher.iv);
  if (plain !== "synthetic-refresh-token") {
    throw new Error("Refresh token round-trip failed");
  }
  try {
    await decryptRefreshToken(
      cipher.encrypted,
      btoa(String.fromCharCode(...new Uint8Array(12).fill(9))),
    );
    throw new Error("Tampered nonce was accepted");
  } catch (error) {
    if (
      error instanceof Error && error.message === "Tampered nonce was accepted"
    ) throw error;
  }
});

Deno.test("transient Google errors retry with capped exponential backoff", () => {
  if (
    !isTransientGoogleFailure(429) || !isTransientGoogleFailure(503) ||
    isTransientGoogleFailure(403)
  ) {
    throw new Error("Google failure classification is incorrect");
  }
  if (
    retryDelaySeconds(1) !== 15 || retryDelaySeconds(5) !== 240 ||
    retryDelaySeconds(20) !== 3600
  ) {
    throw new Error("Retry delay did not follow capped exponential backoff");
  }
});

Deno.test("OAuth URL requests offline access, identity, and a CSRF state", async () => {
  Deno.env.set(
    "GOOGLE_CLIENT_ID",
    "synthetic-client.apps.googleusercontent.test",
  );
  Deno.env.set("GOOGLE_REDIRECT_URI", "https://example.test/google-callback");
  const state = "synthetic-random-state";
  const url = new URL(googleAuthorizationUrl(state));
  const scopes = url.searchParams.get("scope") ?? "";
  if (
    url.searchParams.get("access_type") !== "offline" ||
    url.searchParams.get("prompt") !== "consent"
  ) {
    throw new Error("OAuth did not request offline consent");
  }
  if (!scopes.includes("calendar.events") || !scopes.includes("openid email")) {
    throw new Error("OAuth scopes are incomplete");
  }
  if (
    (await hashState(state)) === state ||
    (await hashState(state)) === (await hashState("different"))
  ) {
    throw new Error("OAuth state hash is not one-way and state-specific");
  }
});

Deno.test("Google event writes are idempotent and notify attendees", async () => {
  const previousFetch = globalThis.fetch;
  const requests: Array<
    { url: string; method: string; body: Record<string, unknown> }
  > = [];
  globalThis.fetch = async (input, init = {}) => {
    requests.push({
      url: String(input),
      method: init.method ?? "GET",
      body: JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>,
    });
    return new Response(null, { status: 200 });
  };
  try {
    await upsertGoogleEvent("synthetic-access-token", appointment);
    await upsertGoogleEvent("synthetic-access-token", {
      ...appointment,
      google_event_id: appointment.id.replaceAll("-", ""),
    });
    if (
      requests[0]?.method !== "POST" ||
      !requests[0]?.url.includes("sendUpdates=all")
    ) {
      throw new Error("Event creation did not notify attendees");
    }
    if (requests[0]?.body.id !== appointment.id.replaceAll("-", "")) {
      throw new Error("Event did not use deterministic Google ID");
    }
    if (requests[1]?.method !== "PATCH" || "id" in requests[1].body) {
      throw new Error("Event update did not patch existing event safely");
    }
  } finally {
    globalThis.fetch = previousFetch;
  }
});

Deno.test("deleting an already-missing Google event is treated as complete", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 404 });
  try {
    await deleteGoogleEvent("synthetic-access-token", {
      ...appointment,
      google_event_id: appointment.id.replaceAll("-", ""),
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});
