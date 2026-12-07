import {
  type AppointmentForGoogle,
  CLINIC_GOOGLE_EMAIL,
  corsHeaders,
  decryptRefreshToken,
  deleteGoogleEvent,
  encryptRefreshToken,
  getAccessToken,
  googleAuthorizationUrl,
  hashState,
  isTransientGoogleFailure,
  json,
  patientFor,
  redirect,
  requireClinicAdmin,
  requireClinicMember,
  requiredEnv,
  retryDelaySeconds,
  safeErrorMessage,
  serviceClient,
  upsertGoogleEvent,
} from "./google-calendar.ts";

const MAX_ATTEMPTS = 8;

function preflight(request: Request) {
  return request.method === "OPTIONS"
    ? new Response("ok", { headers: corsHeaders(request) })
    : null;
}

function authenticatedError(request: Request, error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  const status = message === "Authentication required"
    ? 401
    : message.includes("required") || message.includes("deactivated")
    ? 403
    : 500;
  return json(request, {
    error: status === 401 || status === 403
      ? message
      : "Google Calendar request failed.",
  }, status);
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
    await admin.from("google_calendar_oauth_states").delete().lt(
      "expires_at",
      new Date().toISOString(),
    );
    const { error } = await admin.from("google_calendar_oauth_states").insert({
      state_hash,
      user_id: user.id,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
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
    const { data: stateRow, error: stateError } = await admin
      .from("google_calendar_oauth_states")
      .delete()
      .eq("state_hash", await hashState(state))
      .gt("expires_at", new Date().toISOString())
      .select("user_id")
      .maybeSingle();
    if (stateError || !stateRow) {
      return redirect("/settings?google_calendar=invalid_state");
    }
    if (url.searchParams.get("error")) {
      return redirect("/settings?google_calendar=denied");
    }
    const { data: adminMember } = await admin
      .from("users")
      .select("role, status")
      .eq("id", stateRow.user_id)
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
      identity.email?.toLowerCase() !== CLINIC_GOOGLE_EMAIL ||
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
      const { data: existing } = await admin
        .from("google_calendar_connections")
        .select("encrypted_refresh_token, token_iv")
        .eq("id", 1)
        .maybeSingle();
      if (!existing) {
        return redirect("/settings?google_calendar=missing_refresh_token");
      }
      encrypted = existing.encrypted_refresh_token;
      iv = existing.token_iv;
    }

    const { error: storeError } = await admin.from(
      "google_calendar_connections",
    ).upsert({
      id: 1,
      account_email: identity.email.toLowerCase(),
      encrypted_refresh_token: encrypted,
      token_iv: iv,
      status: "connected",
      last_error: null,
    });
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
    const { data, error } = await admin
      .from("google_calendar_connections")
      .select("account_email, status, last_synced_at, last_error")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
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
    const { admin } = await requireClinicAdmin(request);
    const { data: connection } = await admin
      .from("google_calendar_connections")
      .select("encrypted_refresh_token, token_iv")
      .eq("id", 1)
      .maybeSingle();
    if (connection) {
      const token = await decryptRefreshToken(
        connection.encrypted_refresh_token,
        connection.token_iv,
      );
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      }).catch(() => undefined);
      const { error } = await admin.from("google_calendar_connections").delete()
        .eq("id", 1);
      if (error) throw error;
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

function constantTimeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export async function worker(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  const secret = request.headers.get("x-worker-secret") ?? "";
  if (!constantTimeEqual(secret, requiredEnv("GOOGLE_SYNC_WORKER_SECRET"))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const admin = serviceClient();
  const { data: connection, error: connectionError } = await admin
    .from("google_calendar_connections")
    .select("status")
    .eq("id", 1)
    .maybeSingle();
  if (connectionError) {
    return new Response("Connection status unavailable", { status: 500 });
  }
  if (connection?.status !== "connected") {
    return Response.json({ processed: 0, reason: "not_connected" });
  }

  const { data: jobs, error: claimError } = await admin.rpc(
    "claim_google_calendar_sync_jobs",
    { p_limit: 10 },
  );
  if (claimError) return new Response("Queue unavailable", { status: 500 });
  let processed = 0;
  for (const job of jobs ?? []) {
    const { data: appointment, error: appointmentError } = await admin
      .from("appointments")
      .select(
        "id, patient_id, start_at, end_at, status, google_event_id, google_calendar_id, google_sync_revision, patients(full_name, op_number, email)",
      )
      .eq("id", job.appointment_id)
      .maybeSingle();
    if (appointmentError) {
      await retryJob(admin, job, appointmentError, false);
      continue;
    }
    if (!appointment) {
      await admin.from("google_calendar_sync_jobs").delete().eq("id", job.id);
      continue;
    }
    const current = appointment as AppointmentForGoogle;
    if (current.google_sync_revision > job.revision) {
      await admin.from("google_calendar_sync_jobs").delete().eq("id", job.id);
      continue;
    }

    try {
      const accessToken = await getAccessToken(admin);
      if (current.status === "cancelled" || job.operation === "cancel") {
        await deleteGoogleEvent(accessToken, current);
        await admin.from("appointments").update({
          google_sync_status: "cancelled",
          google_synced_at: new Date().toISOString(),
          google_sync_error: null,
        }).eq("id", current.id).eq("google_sync_revision", job.revision);
        await admin.from("google_calendar_connections").update({
          last_synced_at: new Date().toISOString(),
          last_error: null,
        }).eq("id", 1);
      } else {
        await upsertGoogleEvent(accessToken, current);
        const email = patientFor(current)?.email?.trim() ?? "";
        const invalidInvite = !!email &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        const { error: saveError } = await admin.from("appointments").update({
          google_event_id: current.google_event_id ||
            current.id.replaceAll("-", "").toLowerCase(),
          google_calendar_id: current.google_calendar_id || "primary",
          google_sync_status: "synced",
          google_synced_at: new Date().toISOString(),
          google_sync_error: invalidInvite
            ? "Patient email is invalid; invitation was skipped."
            : null,
        }).eq("id", current.id).eq("google_sync_revision", job.revision);
        if (saveError) throw saveError;
        await admin.from("google_calendar_connections").update({
          last_synced_at: new Date().toISOString(),
          last_error: null,
        }).eq("id", 1);
      }
      await admin.from("google_calendar_sync_jobs").delete().eq("id", job.id);
      processed++;
    } catch (error) {
      await retryJob(admin, job, error, true);
    }
  }
  return Response.json({ processed });
}

async function retryJob(
  admin: ReturnType<typeof serviceClient>,
  job: Record<string, unknown>,
  error: unknown,
  googleFailure: boolean,
) {
  const attempts = Number(job.attempts ?? 1);
  const message = safeErrorMessage(error);
  const match = message.match(/\((\d{3})\)/);
  const permanentAuthError =
    message.includes("Google authorization expired or was revoked") ||
    message.includes("Google Calendar is not connected");
  const transient = permanentAuthError
    ? false
    : googleFailure && match
    ? isTransientGoogleFailure(Number(match[1]))
    : true;
  if (transient && attempts < MAX_ATTEMPTS) {
    await admin.from("google_calendar_sync_jobs").update({
      available_at: new Date(Date.now() + retryDelaySeconds(attempts) * 1000)
        .toISOString(),
      locked_until: null,
      last_error: message,
    }).eq("id", job.id);
    return;
  }
  await admin.from("appointments").update({
    google_sync_status: "failed",
    google_sync_error: message,
  }).eq("id", job.appointment_id).eq("google_sync_revision", job.revision);
  await admin.from("google_calendar_connections").update({
    last_error: message,
  }).eq("id", 1);
  await admin.from("google_calendar_sync_jobs").delete().eq("id", job.id);
}
