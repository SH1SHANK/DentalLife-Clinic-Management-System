import {
  createGoogleCalendarGateway,
  createSupabaseSyncStore,
  processSyncJobs,
} from "./calendar-sync.ts";
import {
  SINGLE_CLINIC_ID,
  authErrorResponse,
  configuredClinicGoogleEmail,
  getRequestId,
  json,
  logEvent,
  preflight,
  redirect,
  requireClinicAdmin,
  requireClinicMember,
  requiredEnv,
  serviceClient,
} from "./clinic-edge.ts";
import {
  decryptRefreshToken,
  encryptRefreshToken,
  getAccessToken,
  googleAuthorizationUrl,
  hashState,
} from "./google-calendar.ts";
import {
  authenticateWorker,
  GOOGLE_CALENDAR_WORKER_CREDENTIALS,
  workerUnauthorizedResponse,
} from "./workers/auth.ts";

function authenticatedError(request: Request, error: unknown) {
  return authErrorResponse(request, error, "Google Calendar request failed.");
}

export async function connect(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { user, admin } = await requireClinicAdmin(request);
    const state = crypto.randomUUID() + crypto.randomUUID();
    const state_hash = await hashState(state);
    const { error } = await admin.rpc("create_google_calendar_oauth_state", {
      p_state_hash: state_hash,
      p_user_id: user.id,
      p_operation: "connect",
      p_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    if (error) throw error;
    return json(request, { authorization_url: googleAuthorizationUrl(state) });
  } catch (error) {
    return authenticatedError(request, error);
  }
}

export async function callback(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  if (!state) return redirect("/settings?google_calendar=invalid_state");
  try {
    const admin = serviceClient();
    const { data: stateRows, error: stateError } = await admin.rpc(
      "consume_google_calendar_oauth_state",
      {
        p_state_hash: await hashState(state),
        p_operation: "connect",
      },
    );
    const stateRow = Array.isArray(stateRows) ? stateRows[0] : stateRows;
    if (stateError || !stateRow) {
      return redirect("/settings?google_calendar=invalid_state");
    }
    if (url.searchParams.get("error")) {
      return redirect("/settings?google_calendar=denied");
    }
    const { data: adminMember } = await admin
      .from("clinic_members")
      .select("role, status")
      .eq("user_id", stateRow.user_id)
      .eq("clinic_id", SINGLE_CLINIC_ID)
      .maybeSingle();
    if (
      (adminMember?.role !== "super_admin" && adminMember?.role !== "admin") ||
      adminMember.status !== "active"
    ) {
      return redirect("/settings?google_calendar=invalid_state");
    }

    const code = url.searchParams.get("code");
    if (!code) return redirect("/settings?google_calendar=failed");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: requiredEnv("GOOGLE_CLIENT_ID"),
        client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
        redirect_uri: requiredEnv("GOOGLE_REDIRECT_URI"),
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const tokens = await tokenResponse.json().catch(() => ({})) as {
      access_token?: string;
      refresh_token?: string;
    };
    if (!tokenResponse.ok || !tokens.access_token) {
      return redirect("/settings?google_calendar=failed");
    }

    const identityResponse = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    const identity = await identityResponse.json().catch(() => ({})) as {
      email?: string;
      email_verified?: boolean;
    };
    if (
      !identityResponse.ok ||
      identity.email?.toLowerCase() !== configuredClinicGoogleEmail() ||
      identity.email_verified !== true
    ) {
      if (tokens.refresh_token) {
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: tokens.refresh_token }),
        }).catch(() => undefined);
      }
      return redirect("/settings?google_calendar=account_mismatch");
    }

    let encrypted = "";
    let iv = "";
    if (tokens.refresh_token) {
      ({ encrypted, iv } = await encryptRefreshToken(tokens.refresh_token));
    } else {
      const { data: existingRows } = await admin.rpc(
        "get_google_calendar_connection",
        { p_include_secret: true },
      );
      const existing = Array.isArray(existingRows)
        ? existingRows[0]
        : existingRows;
      if (!existing?.encrypted_refresh_token || !existing?.token_iv) {
        return redirect("/settings?google_calendar=missing_refresh_token");
      }
      encrypted = existing.encrypted_refresh_token;
      iv = existing.token_iv;
    }

    const { error: storeError } = await admin.rpc(
      "upsert_google_calendar_connection",
      {
        p_account_email: identity.email.toLowerCase(),
        p_encrypted_refresh_token: encrypted,
        p_token_iv: iv,
        p_actor_id: stateRow.user_id,
      },
    );
    if (storeError) return redirect("/settings?google_calendar=failed");
    return redirect("/settings?google_calendar=connected");
  } catch {
    return redirect("/settings?google_calendar=failed");
  }
}

export async function status(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    const { admin } = await requireClinicAdmin(request);
    const { data: rows, error } = await admin.rpc(
      "get_google_calendar_connection",
      { p_include_secret: false },
    );
    if (error) throw error;
    const data = Array.isArray(rows) ? rows[0] : rows;
    return json(request, {
      connected: data?.status === "connected",
      status: data?.status ?? "not_connected",
      account_email: data?.account_email ?? null,
      last_synced_at: data?.last_synced_at ?? null,
      error: data?.last_error ?? null,
    });
  } catch (error) {
    return authenticatedError(request, error);
  }
}

export async function disconnect(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { user, admin } = await requireClinicAdmin(request);
    
    // Get connection for token revocation
    const { data: rows } = await admin.rpc("get_google_calendar_connection", {
      p_include_secret: true,
    });
    const connection = Array.isArray(rows) ? rows[0] : rows;
    
    // Atomic disconnect (deletes connection + pending jobs)
    const { error } = await admin.rpc("disconnect_google_calendar", {
      p_actor_id: user.id,
    });
    if (error) throw error;
    
    // Best-effort token revocation
    if (connection?.encrypted_refresh_token && connection?.token_iv) {
      const token = await decryptRefreshToken(
        connection.encrypted_refresh_token,
        connection.token_iv,
      );
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      }).catch(() => undefined);
    }
    
    return json(request, { disconnected: true });
  } catch (error) {
    return authenticatedError(request, error);
  }
}

export async function retryAppointment(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { admin } = await requireClinicMember(request);
    const body = await request.json().catch(() => null) as {
      appointment_id?: string;
    } | null;
    if (
      !body?.appointment_id ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
        body.appointment_id,
      )
    ) {
      return json(
        request,
        { error: "A valid appointment ID is required." },
        400,
      );
    }
    const { data: appointment, error: lookupError } = await admin
      .from("appointments").select("id").eq("id", body.appointment_id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!appointment) {
      return json(request, { error: "Appointment not found." }, 404);
    }
    const { error } = await admin.rpc("retry_google_calendar_sync", {
      p_appointment_id: body.appointment_id,
    });
    if (error) throw error;
    return json(request, { queued: true });
  } catch (error) {
    return authenticatedError(request, error);
  }
}

export async function worker(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed." }, 405);
  }
  if (!authenticateWorker(request, GOOGLE_CALENDAR_WORKER_CREDENTIALS)) {
    return workerUnauthorizedResponse(request);
  }

  const requestId = getRequestId(request);
  const admin = serviceClient();
  const { data: connectionRows, error: connectionError } = await admin.rpc(
    "get_google_calendar_connection",
    { p_include_secret: false },
  );
  const connection = Array.isArray(connectionRows)
    ? connectionRows[0]
    : connectionRows;
  if (connectionError) {
    logEvent("error", "google_calendar_connection_unavailable", {}, requestId);
    return json(request, { error: "Connection status unavailable" }, 500);
  }
  if (connection?.status !== "connected") {
    return json(request, { processed: 0, reason: "not_connected" });
  }

  // Check backoff
  if (connection?.backoff_until && new Date(connection.backoff_until) > new Date()) {
    return json(request, { processed: 0, reason: "backoff" });
  }

  const processed = await processSyncJobs(
    createSupabaseSyncStore(admin),
    createGoogleCalendarGateway(admin),
  );
  logEvent("info", "google_calendar_worker_complete", { processed }, requestId);
  return json(request, { processed });
}
