import {
  callback,
  connect,
  retryAppointment,
  status,
  worker,
} from "./handlers.ts";
import { encryptRefreshToken, getGoogleEvent } from "./google-calendar.ts";

const TEST_ENV: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.test",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  GOOGLE_REDIRECT_URI:
    "https://example.supabase.co/functions/v1/google-calendar-callback",
  GOOGLE_TOKEN_ENCRYPTION_KEY: btoa(
    String.fromCharCode(...new Uint8Array(32).fill(7)),
  ),
  GOOGLE_SYNC_WORKER_SECRET: "worker-secret-value",
  DENTALLIFE_APP_URL: "https://clinic.example.test",
};

function setupEnv() {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    Deno.env.set(key, value);
  }
}

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

Deno.test("getGoogleEvent returns event data or null on 404", async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("missing")) return new Response(null, { status: 404 });
    return jsonResponse({ id: "evt1", summary: "Dental appointment" });
  };
  try {
    const found = await getGoogleEvent("token", {
      id: "12345678-1234-1234-1234-123456789abc",
      google_event_id: "evt1",
      google_calendar_id: "primary",
    });
    if (found?.id !== "evt1") throw new Error("Expected Google event object");

    const missing = await getGoogleEvent("token", {
      id: "12345678-1234-1234-1234-123456789abc",
      google_event_id: "missing",
      google_calendar_id: "primary",
    });
    if (missing !== null) throw new Error("Expected null for 404 event");
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("connect rejects unauthenticated and non-admin callers", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "staff-1", app_metadata: {} });
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return jsonResponse({
        user_id: "staff-1",
        role: "staff",
        status: "active",
      });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const unauth = await connect(
      new Request("https://example.supabase.co/functions/v1/google-calendar-connect", {
        method: "POST",
      }),
    );
    if (unauth.status !== 401) {
      throw new Error(`Expected 401 for unauthenticated, got ${unauth.status}`);
    }

    const nonAdmin = await connect(
      new Request("https://example.supabase.co/functions/v1/google-calendar-connect", {
        method: "POST",
        headers: { Authorization: "Bearer staff-jwt" },
      }),
    );
    if (nonAdmin.status !== 403) {
      throw new Error(`Expected 403 for staff caller, got ${nonAdmin.status}`);
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("connect creates hashed OAuth state and returns authorization URL", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let insertedStateHash = "";

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");
    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "admin-1" });
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return jsonResponse({
        user_id: "admin-1",
        role: "admin",
        status: "active",
      });
    }
    if (url.includes("/rest/v1/rpc/create_google_calendar_oauth_state")) {
      const body = JSON.parse(String(init.body)) as { p_state_hash: string };
      insertedStateHash = body.p_state_hash;
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const res = await connect(
      new Request("https://example.supabase.co/functions/v1/google-calendar-connect", {
        method: "POST",
        headers: { Authorization: "Bearer dentist-jwt" },
      }),
    );
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const payload = await res.json() as { authorization_url: string };
    const authUrl = new URL(payload.authorization_url);
    const rawState = authUrl.searchParams.get("state") ?? "";
    if (!rawState || !insertedStateHash || insertedStateHash === rawState) {
      throw new Error("Expected raw state in URL and hashed state in DB");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("callback handles invalid/expired state, denial, mismatch, missing refresh token, and valid connection", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let mode: "invalid_state" | "denied" | "mismatch" | "missing_refresh" | "valid" =
    "invalid_state";
  let revoked = false;
  let upsertedEmail = "";

  const dentistId = "11111111-1111-1111-1111-111111111111";

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");
    if (url.includes("/rest/v1/rpc/consume_google_calendar_oauth_state")) {
      if (mode === "invalid_state") return jsonResponse([]);
      return jsonResponse([{ user_id: dentistId, operation: "connect" }]);
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return jsonResponse({
        role: "admin",
        status: "active",
      });
    }
    if (url === "https://oauth2.googleapis.com/token") {
      if (mode === "missing_refresh") {
        return jsonResponse({ access_token: "access-1" });
      }
      return jsonResponse({
        access_token: "access-1",
        refresh_token: "refresh-1",
      });
    }
    if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
      return jsonResponse({
        email: mode === "mismatch"
          ? "other@gmail.com"
          : "cloud.dentallife@gmail.com",
        email_verified: true,
      });
    }
    if (url === "https://oauth2.googleapis.com/revoke") {
      revoked = true;
      return new Response(null, { status: 200 });
    }
    if (url.includes("/rest/v1/rpc/get_google_calendar_connection")) {
      return jsonResponse([]);
    }
    if (url.includes("/rest/v1/rpc/upsert_google_calendar_connection")) {
      const body = JSON.parse(String(init.body)) as { p_account_email: string };
      upsertedEmail = body.p_account_email;
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const r1 = await callback(
      new Request("https://example.supabase.co/functions/v1/google-calendar-callback?state=s1&code=c1"),
    );
    if (!r1.headers.get("location")?.endsWith("/settings?google_calendar=invalid_state")) {
      throw new Error("Expected invalid_state redirect");
    }

    mode = "denied";
    const r2 = await callback(
      new Request("https://example.supabase.co/functions/v1/google-calendar-callback?state=s1&error=access_denied"),
    );
    if (!r2.headers.get("location")?.endsWith("/settings?google_calendar=denied")) {
      throw new Error("Expected denied redirect");
    }

    mode = "mismatch";
    const r3 = await callback(
      new Request("https://example.supabase.co/functions/v1/google-calendar-callback?state=s1&code=c1"),
    );
    if (
      !r3.headers.get("location")?.endsWith("/settings?google_calendar=account_mismatch") ||
      !revoked
    ) {
      throw new Error(
        `Expected account_mismatch redirect and token revocation, got ${r3.headers.get("location")} (revoked=${revoked})`,
      );
    }

    mode = "missing_refresh";
    const r4 = await callback(
      new Request("https://example.supabase.co/functions/v1/google-calendar-callback?state=s1&code=c1"),
    );
    if (!r4.headers.get("location")?.endsWith("/settings?google_calendar=missing_refresh_token")) {
      throw new Error("Expected missing_refresh_token redirect");
    }

    mode = "valid";
    const r5 = await callback(
      new Request("https://example.supabase.co/functions/v1/google-calendar-callback?state=s1&code=c1"),
    );
    if (
      !r5.headers.get("location")?.endsWith("/settings?google_calendar=connected") ||
      upsertedEmail !== "cloud.dentallife@gmail.com"
    ) {
      throw new Error("Expected connected redirect and stored clinic email");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("status and retryAppointment validate auth and request payloads", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "admin-1" });
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return jsonResponse({
        user_id: "admin-1",
        role: "admin",
        status: "active",
      });
    }
    if (url.includes("/rest/v1/rpc/get_google_calendar_connection")) {
      return jsonResponse([{
        account_email: "cloud.dentallife@gmail.com",
        status: "connected",
        last_synced_at: null,
        last_error: null,
      }]);
    }
    if (url.includes("/rest/v1/appointments")) {
      return jsonResponse({ id: "12345678-1234-1234-1234-123456789abc" });
    }
    if (url.includes("/rest/v1/rpc/retry_google_calendar_sync")) {
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const statusRes = await status(
      new Request("https://example.supabase.co/functions/v1/google-calendar-status", {
        headers: { Authorization: "Bearer dentist-jwt" },
      }),
    );
    const statusBody = await statusRes.json() as { connected: boolean };
    if (!statusBody.connected) throw new Error("Expected connected status");

    const badPayload = await retryAppointment(
      new Request("https://example.supabase.co/functions/v1/google-calendar-retry", {
        method: "POST",
        headers: {
          Authorization: "Bearer dentist-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ appointment_id: "not-a-uuid" }),
      }),
    );
    if (badPayload.status !== 400) {
      throw new Error(`Expected 400 for invalid UUID, got ${badPayload.status}`);
    }

    const okRetry = await retryAppointment(
      new Request("https://example.supabase.co/functions/v1/google-calendar-retry", {
        method: "POST",
        headers: {
          Authorization: "Bearer dentist-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          appointment_id: "12345678-1234-1234-1234-123456789abc",
        }),
      }),
    );
    if (okRetry.status !== 200) {
      throw new Error(`Expected 200 for valid retry, got ${okRetry.status}`);
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("worker handles auth, sync, cancel, stale revisions, transient retries, and revoked credentials", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  const cipher = await encryptRefreshToken("refresh-token");

  let scenario: "sync" | "cancel" | "stale" | "transient" | "revoked" = "sync";
  let apptUpdatePayload: Record<string, unknown> | null = null;
  let jobRetried = false;
  let jobDeleted = false;

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");
    if (url.includes("/rest/v1/rpc/get_google_calendar_connection")) {
      return jsonResponse([{
        status: "connected",
        encrypted_refresh_token: cipher.encrypted,
        token_iv: cipher.iv,
      }]);
    }
    if (url.includes("/rest/v1/rpc/mark_google_calendar_connection_expired")) {
      return new Response(null, { status: 204 });
    }
    if (url.includes("/rest/v1/rpc/claim_google_calendar_sync_jobs")) {
      return jsonResponse([
        {
          id: "job-1",
          appointment_id: "12345678-1234-1234-1234-123456789abc",
          revision: 1,
          operation: scenario === "cancel" ? "cancel" : "sync",
          attempts: 1,
          worker_token: "token-1",
        },
      ]);
    }
    if (url.includes("/rest/v1/appointments")) {
      return jsonResponse({
        id: "12345678-1234-1234-1234-123456789abc",
        patient_id: "p-1",
        start_at: "2026-12-08T04:30:00.000Z",
        end_at: "2026-12-08T05:00:00.000Z",
        status: scenario === "cancel" ? "cancelled" : "scheduled",
        google_event_id: null,
        google_calendar_id: null,
        google_sync_revision: scenario === "stale" ? 2 : 1,
        patients: {
          full_name: "Synthetic Patient",
          op_number: "OP-1",
          email: "patient@example.test",
        },
      });
    }
    if (url.includes("/rest/v1/rpc/complete_google_calendar_sync_job")) {
      const body = JSON.parse(String(init.body)) as { p_status: string };
      apptUpdatePayload = { google_sync_status: body.p_status };
      jobDeleted = true;
      return jsonResponse(true);
    }
    if (url.includes("/rest/v1/rpc/reschedule_google_calendar_sync_job")) {
      jobRetried = true;
      return jsonResponse(true);
    }
    if (url.includes("/rest/v1/rpc/fail_google_calendar_sync_job")) {
      apptUpdatePayload = { google_sync_status: "failed" };
      jobDeleted = true;
      return jsonResponse(true);
    }
    if (url.includes("/rest/v1/rpc/drop_stale_google_calendar_sync_job")) {
      jobDeleted = true;
      return jsonResponse(true);
    }
    if (url.includes("/rest/v1/rpc/set_google_calendar_backoff")) {
      return jsonResponse(null);
    }
    if (url.includes("/rest/v1/rpc/record_worker_telemetry")) {
      return jsonResponse(crypto.randomUUID());
    }
    if (url === "https://oauth2.googleapis.com/token") {
      if (scenario === "revoked") {
        return jsonResponse({ error: "invalid_grant" }, { status: 400 });
      }
      return jsonResponse({ access_token: "access-1" });
    }
    if (url.startsWith("https://www.googleapis.com/calendar/v3/")) {
      if (scenario === "transient") return new Response(null, { status: 503 });
      return jsonResponse({ id: "12345678123412341234123456789abc" });
    }
    return new Response("Not found", { status: 404 });
  };

  const makeWorkerReq = (secret = "worker-secret-value") =>
    new Request("https://example.supabase.co/functions/v1/google-calendar-worker", {
      method: "POST",
      headers: { "x-worker-secret": secret },
    });

  try {
    const unauth = await worker(makeWorkerReq("wrong"));
    if (unauth.status !== 401) throw new Error("Expected 401 for bad worker secret");

    for (const next of ["sync", "cancel", "stale", "transient", "revoked"] as const) {
      scenario = next;
      apptUpdatePayload = null;
      jobRetried = false;
      jobDeleted = false;
      const res = await worker(makeWorkerReq());
      if (res.status !== 200) throw new Error(`Worker failed for ${next}`);

      if (next === "sync" && apptUpdatePayload?.["google_sync_status"] !== "synced") {
        throw new Error("Expected synced status");
      }
      if (next === "cancel" && apptUpdatePayload?.["google_sync_status"] !== "cancelled") {
        throw new Error("Expected cancelled status");
      }
      if (next === "stale" && (!jobDeleted || apptUpdatePayload !== null)) {
        throw new Error("Stale revision job should be deleted without updating appointment");
      }
      if (next === "transient" && (!jobRetried || jobDeleted)) {
        throw new Error("Transient 503 should schedule retry, not delete job");
      }
      if (next === "revoked" && (apptUpdatePayload?.["google_sync_status"] !== "failed" || !jobDeleted)) {
        throw new Error("Revoked token should fail permanently without retry");
      }
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});
