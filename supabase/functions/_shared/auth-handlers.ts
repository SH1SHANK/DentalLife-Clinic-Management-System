import {
  appUrl,
  authErrorResponse,
  configuredClinicGoogleEmail,
  elapsedMs,
  getRequestId,
  json,
  logEvent,
  preflight,
  requireClinicAdmin,
  requireClinicMember,
  sanitizeErrorClass,
  serviceClient,
} from "./clinic-edge.ts";

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REQUEST_CONFIRMATION =
  "Your access request has been submitted. The clinic administrator will review your request.";

class AdministrativeError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function administrativeResponse(request: Request, error: unknown, requestId?: string) {
  const id = requestId ?? getRequestId(request);
  if (error instanceof AdministrativeError) {
    logEvent("warn", "administrative_request_rejected", {
      outcome: "rejected",
      status: error.status,
      error_class: error.status === 403 ? "forbidden" : "validation_error",
    }, id);
    return json(request, { error: error.message }, error.status, id);
  }
  return authErrorResponse(request, error, "Request failed.", id);
}

async function administrativeRpc<T>(
  admin: ReturnType<typeof serviceClient>,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) {
    if (["PT400", "PT403", "PT404", "PT409"].includes(error.code)) {
      throw new AdministrativeError(error.message, Number(error.code.slice(2)));
    }
    throw error;
  }
  return data as T;
}

type ProvisionedStaff = { user_id: string; invited: boolean };
type StaffReservation =
  | (ProvisionedStaff & { complete: true })
  | { complete: false; claim_id: string; email: string; full_name: string; user_id: string | null; send_invite: boolean };

async function provisionStaffUser(
  admin: ReturnType<typeof serviceClient>,
  params: {
    p_actor_id: string;
    p_request_id?: string;
    p_email?: string;
    p_full_name?: string;
    p_designation?: string | null;
  },
): Promise<ProvisionedStaff> {
  const prepare = () => administrativeRpc<StaffReservation>(
    admin, "admin_prepare_staff", params,
  );
  const reservation = await prepare();
  if (reservation.complete) {
    return { user_id: reservation.user_id, invited: reservation.invited };
  }
  if (reservation.email === configuredClinicGoogleEmail()) {
    throw new AdministrativeError("Super Admin email cannot be provisioned as staff.", 400);
  }

  let userId = reservation.user_id;
  if (!userId) {
    if (!reservation.send_invite) {
      throw new AdministrativeError("An invitation is already in progress. Retry shortly.", 409);
    }
    const { data, error } = await admin.auth.admin.inviteUserByEmail(
      reservation.email,
      {
        redirectTo: appUrl("/create-account"),
        data: { full_name: reservation.full_name },
      },
    );
    if (error) {
      logEvent("warn", "staff_invite_response_unconfirmed", {
        reservation_id: reservation.claim_id,
        actor_id: params.p_actor_id,
      });
    }
    // Resolve an ambiguous invite response against the same reservation in PostgreSQL.
    userId = data?.user?.id ?? null;
  }

  return administrativeRpc<ProvisionedStaff>(admin, "admin_finish_staff", {
    p_actor_id: params.p_actor_id,
    p_claim_id: reservation.claim_id,
    p_user_id: userId,
  });
}

export async function submitAccessRequest(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405, requestId);
    }

    const body = await request.json().catch(() => null) as {
      full_name?: unknown;
      email?: unknown;
      designation?: unknown;
    } | null;

    const fullName = typeof body?.full_name === "string"
      ? body.full_name.trim()
      : "";
    const email = typeof body?.email === "string"
      ? body.email.trim().toLowerCase()
      : "";
    const designation = typeof body?.designation === "string"
      ? body.designation.trim().slice(0, 100) || null
      : null;

    if (fullName.length < 2 || fullName.length > 120) {
      return json(
        request,
        { error: "Enter your full name (2 to 120 characters)." },
        400,
      );
    }
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return json(request, { error: "Enter a valid email address." }, 400);
    }

    const admin = serviceClient();

    const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    const { count: recentCount } = await admin
      .from("access_requests")
      .select("id", { count: "exact", head: true })
      .gte("requested_at", fiveMinAgo);

    if ((recentCount ?? 0) >= 20) {
      return json(
        request,
        { error: "Too many access requests right now. Please try again later." },
        429,
      );
    }

    const { data: existingMember } = await admin.rpc(
      "has_clinic_member_email",
      { p_email: email },
    );
    if (existingMember) {
      return json(request, { submitted: true, message: REQUEST_CONFIRMATION });
    }

    const { data: existingPending } = await admin
      .from("access_requests")
      .select("id")
      .eq("email", email)
      .eq("status", "pending")
      .maybeSingle();
    if (existingPending) {
      return json(request, { submitted: true, message: REQUEST_CONFIRMATION });
    }

    const fifteenMinAgo = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: recentForEmail } = await admin
      .from("access_requests")
      .select("id")
      .eq("email", email)
      .gte("requested_at", fifteenMinAgo)
      .maybeSingle();
    if (recentForEmail) {
      return json(request, { submitted: true, message: REQUEST_CONFIRMATION });
    }

    const { error: insertError } = await admin.from("access_requests").insert({
      full_name: fullName,
      email,
      designation,
      status: "pending",
    });
    if (insertError) {
      if (insertError.code === "23505") {
        return json(request, {
          submitted: true,
          message: REQUEST_CONFIRMATION,
        });
      }
      throw insertError;
    }

    logEvent("info", "access_request_submitted", {
      outcome: "ok",
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, { submitted: true, message: REQUEST_CONFIRMATION }, 200, requestId);
  } catch (error) {
    return authErrorResponse(request, error, "Request failed.", requestId);
  }
}

export async function listAccessRequests(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  try {
    if (request.method !== "GET" && request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405, requestId);
    }
    const { admin } = await requireClinicAdmin(request);
    const { data, error } = await admin
      .from("access_requests")
      .select(
        "id, full_name, email, designation, status, requested_at, reviewed_at, reviewed_by, rejection_reason",
      )
      .order("requested_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    logEvent("info", "access_requests_listed", {
      outcome: "ok",
      count: (data ?? []).length,
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, { requests: data ?? [] }, 200, requestId);
  } catch (error) {
    return authErrorResponse(request, error, "Request failed.", requestId);
  }
}

export async function approveAccessRequest(
  request: Request,
): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405, requestId);
    }
    const { user: adminUser, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      request_id?: string;
    } | null;

    if (!body?.request_id || !UUID_RE.test(body.request_id)) {
      return json(request, { error: "A valid request ID is required." }, 400, requestId);
    }

    const result = await provisionStaffUser(admin, {
      p_actor_id: adminUser.id,
      p_request_id: body.request_id,
    });
    logEvent("info", "access_request_approved", {
      outcome: "ok",
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, { approved: true, ...result }, 200, requestId);
  } catch (error) {
    return administrativeResponse(request, error, requestId);
  }
}

export async function rejectAccessRequest(
  request: Request,
): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405, requestId);
    }
    const { user: adminUser, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      request_id?: string;
      rejection_reason?: string;
    } | null;

    if (!body?.request_id || !UUID_RE.test(body.request_id)) {
      return json(request, { error: "A valid request ID is required." }, 400, requestId);
    }

    const reason = typeof body.rejection_reason === "string"
      ? body.rejection_reason.trim().slice(0, 300) || null
      : null;
    const result = await administrativeRpc(admin, "admin_reject_access_request", {
      p_actor_id: adminUser.id,
      p_request_id: body.request_id,
      p_reason: reason,
    });
    logEvent("info", "access_request_rejected", {
      outcome: "ok",
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, result, 200, requestId);
  } catch (error) {
    return administrativeResponse(request, error, requestId);
  }
}

export async function manageStaff(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  try {
    const { user: callerUser, admin } =
      await requireClinicAdmin(request);

    if (request.method === "GET") {
      const { data, error } = await admin.rpc("list_clinic_directory_service");
      if (error) throw error;
      logEvent("info", "staff_directory_listed", {
        outcome: "ok",
        count: (data ?? []).length,
        duration_ms: elapsedMs(startedAt),
      }, requestId);
      return json(request, { members: data ?? [] }, 200, requestId);
    }

    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405, requestId);
    }

    const body = await request.json().catch(() => null) as {
      action?: string;
      member_id?: string;
      full_name?: string;
      email?: string;
      designation?: string;
    } | null;

    if (body?.action === "create_staff") {
      const fullName = typeof body.full_name === "string"
        ? body.full_name.trim()
        : "";
      const email = typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
      const designation = typeof body.designation === "string"
        ? body.designation.trim().slice(0, 100) || null
        : null;

      if (fullName.length < 2 || fullName.length > 120) {
        return json(request, { error: "Enter a valid full name." }, 400, requestId);
      }
      if (!EMAIL_RE.test(email) || email.length > 254) {
        return json(request, { error: "Enter a valid email address." }, 400, requestId);
      }
      if (email === configuredClinicGoogleEmail()) {
        return json(
          request,
          { error: "Super Admin email cannot be created as staff." },
          400,
          requestId,
        );
      }

      const result = await provisionStaffUser(admin, {
        p_actor_id: callerUser.id,
        p_full_name: fullName,
        p_email: email,
        p_designation: designation,
      });
      logEvent("info", "staff_created", {
        outcome: "ok",
        duration_ms: elapsedMs(startedAt),
      }, requestId);
      return json(request, { created: true, ...result }, 200, requestId);
    }

    const action = body?.action;
    const memberId = body?.member_id;
    if (
      !memberId ||
      !UUID_RE.test(memberId) ||
      (action !== "deactivate" &&
        action !== "reactivate" &&
        action !== "promote_to_admin" &&
        action !== "demote_to_staff")
    ) {
      return json(
        request,
        { error: "Valid action and user ID are required." },
        400,
        requestId,
      );
    }

    const result = await administrativeRpc(admin, "admin_change_staff", {
      p_actor_id: callerUser.id,
      p_target_id: memberId,
      p_action: action,
    });
    logEvent("info", "staff_status_changed", {
      outcome: "ok",
      action,
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, result, 200, requestId);
  } catch (error) {
    return administrativeResponse(request, error, requestId);
  }
}

export async function completeAccountSetup(
  request: Request,
): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  const startedAt = performance.now();
  const requestId = getRequestId(request);
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405, requestId);
    }
    const { user, admin } = await requireClinicMember(request);
    const body = await request.json().catch(() => null) as {
      full_name?: unknown;
      phone?: unknown;
      designation?: unknown;
    } | null;

    const fullName = typeof body?.full_name === "string"
      ? body.full_name.trim()
      : "";
    const phone = typeof body?.phone === "string"
      ? body.phone.trim().slice(0, 30) || null
      : null;
    const designation = typeof body?.designation === "string"
      ? body.designation.trim().slice(0, 100) || null
      : null;

    if (fullName.length < 2 || fullName.length > 120) {
      return json(
        request,
        { error: "Enter your full name (2 to 120 characters)." },
        400,
        requestId,
      );
    }

    const result = await administrativeRpc(admin, "complete_account_setup_tx", {
      p_actor_id: user.id,
      p_full_name: fullName,
      p_phone: phone,
      p_designation: designation,
    });
    logEvent("info", "account_setup_completed", {
      outcome: "ok",
      duration_ms: elapsedMs(startedAt),
    }, requestId);
    return json(request, result, 200, requestId);
  } catch (error) {
    return administrativeResponse(request, error, requestId);
  }
}
