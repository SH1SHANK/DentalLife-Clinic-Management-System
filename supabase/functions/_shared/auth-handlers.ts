import {
  appUrl,
  CLINIC_GOOGLE_EMAIL,
  corsHeaders,
  json,
  requireClinicAdmin,
  requireClinicMember,
  requireSuperAdmin,
  serviceClient,
} from "./google-calendar.ts";

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SINGLE_CLINIC_ID = "00000000-0000-0000-0000-000000000001";
const REQUEST_CONFIRMATION =
  "Your access request has been submitted. The clinic administrator will review your request.";

function preflight(request: Request) {
  return request.method === "OPTIONS"
    ? new Response("ok", { headers: corsHeaders(request) })
    : null;
}

function authErrorResponse(request: Request, error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  if (message === "Authentication required") {
    return json(request, { error: message }, 401);
  }
  if (
    message.includes("Administrator") ||
    message.includes("Super Admin") ||
    message.includes("Authorized") ||
    message.includes("deactivated")
  ) {
    return json(request, { error: message }, 403);
  }
  return json(request, { error: "Request failed." }, 500);
}

async function provisionStaffUser(
  admin: ReturnType<typeof serviceClient>,
  params: {
    clinicId: string;
    fullName: string;
    email: string;
    designation: string | null;
  },
): Promise<{ userId: string; invited: boolean }> {
  const targetEmail = params.email.trim().toLowerCase();

  const { data: existingUser } = await admin
    .from("users")
    .select("id")
    .eq("email", targetEmail)
    .maybeSingle();

  if (existingUser) {
    return { userId: existingUser.id, invited: false };
  }

  const { data: usersList } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  const existingAuth = usersList?.users?.find(
    (u) => u.email?.toLowerCase() === targetEmail,
  );

  let targetUserId: string;
  let invited = false;

  if (existingAuth) {
    targetUserId = existingAuth.id;
    await admin.auth.admin.updateUserById(targetUserId, {
      ban_duration: "none",
    });
  } else {
    const { data: inviteData, error: inviteError } = await admin.auth.admin
      .inviteUserByEmail(targetEmail, {
        redirectTo: appUrl("/create-account"),
        data: { full_name: params.fullName },
      });
    if (inviteError || !inviteData.user) {
      throw inviteError ?? new Error("Failed to invite staff user");
    }
    targetUserId = inviteData.user.id;
    invited = true;
  }

  const { error: userError } = await admin.from("users").insert({
    id: targetUserId,
    full_name: params.fullName,
    email: targetEmail,
    designation: params.designation,
    role: "staff",
    status: "active",
  });
  if (userError && userError.code !== "23505") {
    if (invited) {
      await admin.auth.admin.deleteUser(targetUserId).catch(() => undefined);
    }
    throw userError;
  }

  const { error: memberError } = await admin.from("clinic_members").upsert({
    clinic_id: params.clinicId,
    user_id: targetUserId,
    full_name: params.fullName,
    email: targetEmail,
    designation: params.designation,
    role: "staff",
    status: "active",
  }, { onConflict: "user_id" });
  if (memberError) {
    throw memberError;
  }

  return { userId: targetUserId, invited };
}

export async function submitAccessRequest(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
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

    const { data: existingUser } = await admin
      .from("users")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (existingUser) {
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

    return json(request, { submitted: true, message: REQUEST_CONFIRMATION });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}

export async function listAccessRequests(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "GET" && request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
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
    return json(request, { requests: data ?? [] });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}

export async function approveAccessRequest(
  request: Request,
): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { user: adminUser, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      request_id?: string;
    } | null;

    if (!body?.request_id || !UUID_RE.test(body.request_id)) {
      return json(request, { error: "A valid request ID is required." }, 400);
    }

    const { data: reqRow, error: reqError } = await admin
      .from("access_requests")
      .select("id, clinic_id, full_name, email, designation, status")
      .eq("id", body.request_id)
      .maybeSingle();
    if (reqError) throw reqError;
    if (!reqRow) {
      return json(request, { error: "Access request not found." }, 404);
    }
    if (reqRow.status !== "pending") {
      return json(
        request,
        { error: `Request has already been ${reqRow.status}.` },
        409,
      );
    }

    const targetEmail = reqRow.email.trim().toLowerCase();
    if (targetEmail === CLINIC_GOOGLE_EMAIL) {
      return json(
        request,
        { error: "Super Admin email cannot be approved as staff." },
        400,
      );
    }

    const { userId, invited } = await provisionStaffUser(admin, {
      clinicId: reqRow.clinic_id ?? SINGLE_CLINIC_ID,
      fullName: reqRow.full_name,
      email: targetEmail,
      designation: reqRow.designation,
    });

    const { data: updatedReq, error: updateReqError } = await admin
      .from("access_requests")
      .update({
        status: "approved",
        reviewed_at: new Date().toISOString(),
        reviewed_by: adminUser.id,
      })
      .eq("id", reqRow.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateReqError) throw updateReqError;
    if (!updatedReq) {
      return json(request, { error: "Request was already reviewed." }, 409);
    }

    return json(request, {
      approved: true,
      invited,
      user_id: userId,
    });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}

export async function rejectAccessRequest(
  request: Request,
): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { user: adminUser, admin } = await requireClinicAdmin(request);
    const body = await request.json().catch(() => null) as {
      request_id?: string;
      rejection_reason?: string;
    } | null;

    if (!body?.request_id || !UUID_RE.test(body.request_id)) {
      return json(request, { error: "A valid request ID is required." }, 400);
    }

    const { data: reqRow, error: reqError } = await admin
      .from("access_requests")
      .select("id, status")
      .eq("id", body.request_id)
      .maybeSingle();
    if (reqError) throw reqError;
    if (!reqRow) {
      return json(request, { error: "Access request not found." }, 404);
    }
    if (reqRow.status !== "pending") {
      return json(
        request,
        { error: `Request has already been ${reqRow.status}.` },
        409,
      );
    }

    const reason = typeof body.rejection_reason === "string"
      ? body.rejection_reason.trim().slice(0, 300) || null
      : null;

    const { data: updatedReq, error: updateError } = await admin
      .from("access_requests")
      .update({
        status: "rejected",
        reviewed_at: new Date().toISOString(),
        reviewed_by: adminUser.id,
        rejection_reason: reason,
      })
      .eq("id", reqRow.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError) throw updateError;
    if (!updatedReq) {
      return json(request, { error: "Request was already reviewed." }, 409);
    }

    return json(request, { rejected: true });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}

export async function manageStaff(request: Request): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    const { user: callerUser, role: callerRole, admin } =
      await requireClinicAdmin(request);

    if (request.method === "GET") {
      const { data, error } = await admin
        .from("users")
        .select(
          "id, full_name, email, phone, designation, avatar_url, role, status, created_at, last_login_at",
        )
        .order("created_at", { ascending: true });
      if (error) throw error;
      return json(request, { members: data ?? [] });
    }

    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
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
        return json(request, { error: "Enter a valid full name." }, 400);
      }
      if (!EMAIL_RE.test(email) || email.length > 254) {
        return json(request, { error: "Enter a valid email address." }, 400);
      }
      if (email === CLINIC_GOOGLE_EMAIL) {
        return json(
          request,
          { error: "Super Admin email cannot be created as staff." },
          400,
        );
      }

      const { data: existing } = await admin
        .from("users")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (existing) {
        return json(
          request,
          { error: "A user with this email already exists." },
          409,
        );
      }

      const { userId, invited } = await provisionStaffUser(admin, {
        clinicId: SINGLE_CLINIC_ID,
        fullName,
        email,
        designation,
      });

      await admin
        .from("access_requests")
        .update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
          reviewed_by: callerUser.id,
        })
        .eq("email", email)
        .eq("status", "pending");

      return json(request, { created: true, invited, user_id: userId });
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
      );
    }

    const { data: target, error: lookupError } = await admin
      .from("users")
      .select("id, role, status")
      .eq("id", memberId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) {
      return json(request, { error: "User not found." }, 404);
    }
    if (target.role === "super_admin") {
      return json(
        request,
        { error: "The Super Admin account cannot be modified or deactivated." },
        400,
      );
    }
    if (target.id === callerUser.id) {
      return json(
        request,
        { error: "You cannot modify your own role or account status." },
        400,
      );
    }

    if (action === "promote_to_admin" || action === "demote_to_staff") {
      await requireSuperAdmin(request);
      const nextRole = action === "promote_to_admin" ? "admin" : "staff";
      if (target.role === nextRole) {
        return json(request, { updated: true, role: nextRole });
      }
      const { error: roleErr } = await admin
        .from("users")
        .update({ role: nextRole })
        .eq("id", target.id);
      if (roleErr) throw roleErr;

      await admin
        .from("clinic_members")
        .update({ role: nextRole })
        .eq("user_id", target.id);

      return json(request, { updated: true, role: nextRole });
    }

    // deactivate / reactivate
    if (target.role === "admin" && callerRole !== "super_admin") {
      return json(
        request,
        {
          error:
            "Only Super Admin can deactivate or reactivate Admin accounts.",
        },
        403,
      );
    }

    const isDeactivating = action === "deactivate";
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(
      target.id,
      {
        ban_duration: isDeactivating ? "876000h" : "none",
      },
    );
    if (authUpdateError) throw authUpdateError;

    const nextStatus = isDeactivating ? "deactivated" : "active";
    const { error: updateError } = await admin
      .from("users")
      .update({ status: nextStatus })
      .eq("id", target.id);
    if (updateError) throw updateError;

    await admin
      .from("clinic_members")
      .update({
        status: nextStatus,
        deactivated_at: isDeactivating ? new Date().toISOString() : null,
        deactivated_by: isDeactivating ? callerUser.id : null,
      })
      .eq("user_id", target.id);

    return json(request, { updated: true, status: nextStatus });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}

export async function completeAccountSetup(
  request: Request,
): Promise<Response> {
  const option = preflight(request);
  if (option) return option;
  try {
    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }
    const { user, role, admin } = await requireClinicMember(request);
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
      );
    }

    const { data: profile, error: updateError } = await admin
      .from("users")
      .update({
        full_name: fullName,
        phone,
        designation,
        last_login_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select(
        "id, full_name, email, phone, designation, avatar_url, role, status, created_at, last_login_at",
      )
      .single();
    if (updateError) throw updateError;

    await admin
      .from("clinic_members")
      .update({ full_name: fullName, designation })
      .eq("user_id", user.id);

    return json(request, { completed: true, role, profile });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}
