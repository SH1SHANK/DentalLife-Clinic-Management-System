import {
  appUrl,
  CLINIC_GOOGLE_EMAIL,
  json,
  requireClinicAdmin,
  serviceClient,
} from "./google-calendar.ts";
import { corsHeaders } from "./google-calendar.ts";

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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
    message.includes("Authorized") ||
    message.includes("deactivated")
  ) {
    return json(request, { error: message }, 403);
  }
  return json(request, { error: "Request failed." }, 500);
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

    // Basic abuse protection: limit total unreviewed requests created in last 5 minutes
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

    // Do not leak whether email already exists as a member or pending request
    const { data: existingMember } = await admin
      .from("clinic_members")
      .select("id")
      .eq("email", email)
      .maybeSingle();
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

    // Per-email cooldown after recent submissions/rejections to prevent spam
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
        { error: "Main Admin email cannot be approved as staff." },
        400,
      );
    }

    // Check if membership already exists (idempotency)
    const { data: existingMember } = await admin
      .from("clinic_members")
      .select("id, user_id")
      .eq("email", targetEmail)
      .maybeSingle();

    let targetUserId = existingMember?.user_id ?? null;
    let invited = false;

    if (!targetUserId) {
      // Check if an Auth user already exists with this email
      const { data: usersList } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const existingAuth = usersList?.users?.find(
        (u) => u.email?.toLowerCase() === targetEmail,
      );

      if (existingAuth) {
        targetUserId = existingAuth.id;
        // Ensure user is unbanned if previously suspended
        await admin.auth.admin.updateUserById(targetUserId, {
          ban_duration: "none",
        });
      } else {
        const { data: inviteData, error: inviteError } = await admin.auth.admin
          .inviteUserByEmail(targetEmail, {
            redirectTo: appUrl("/reset-password"),
            data: { full_name: reqRow.full_name },
          });
        if (inviteError || !inviteData.user) {
          throw inviteError ?? new Error("Failed to invite staff user");
        }
        targetUserId = inviteData.user.id;
        invited = true;
      }

      const { error: memberError } = await admin.from("clinic_members").insert({
        clinic_id: reqRow.clinic_id,
        user_id: targetUserId,
        full_name: reqRow.full_name,
        email: targetEmail,
        designation: reqRow.designation,
        role: "staff",
        status: "active",
      });
      if (memberError) {
        if (memberError.code !== "23505") {
          if (invited && targetUserId) {
            await admin.auth.admin.deleteUser(targetUserId).catch(() =>
              undefined
            );
          }
          throw memberError;
        }
      }
    }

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
      return json(
        request,
        { error: "Request was already reviewed." },
        409,
      );
    }

    return json(request, {
      approved: true,
      invited,
      user_id: targetUserId,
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
      return json(
        request,
        { error: "Request was already reviewed." },
        409,
      );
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
    const { user: adminUser, admin } = await requireClinicAdmin(request);

    if (request.method === "GET") {
      const { data, error } = await admin
        .from("clinic_members")
        .select(
          "id, user_id, full_name, email, designation, role, status, joined_at, deactivated_at",
        )
        .order("role", { ascending: true })
        .order("joined_at", { ascending: true });
      if (error) throw error;
      return json(request, { members: data ?? [] });
    }

    if (request.method !== "POST") {
      return json(request, { error: "Method not allowed." }, 405);
    }

    const body = await request.json().catch(() => null) as {
      action?: string;
      member_id?: string;
    } | null;

    if (
      !body?.member_id ||
      !UUID_RE.test(body.member_id) ||
      (body.action !== "deactivate" && body.action !== "reactivate")
    ) {
      return json(
        request,
        { error: "Valid action and member ID are required." },
        400,
      );
    }

    const { data: member, error: lookupError } = await admin
      .from("clinic_members")
      .select("id, user_id, role, status")
      .eq("id", body.member_id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!member) {
      return json(request, { error: "Staff member not found." }, 404);
    }
    if (member.role === "admin" || member.user_id === adminUser.id) {
      return json(
        request,
        { error: "The Main Admin account cannot be deactivated." },
        400,
      );
    }

    const isDeactivating = body.action === "deactivate";
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(
      member.user_id,
      {
        ban_duration: isDeactivating ? "876000h" : "none",
      },
    );
    if (authUpdateError) throw authUpdateError;

    const { error: updateError } = await admin
      .from("clinic_members")
      .update({
        status: isDeactivating ? "deactivated" : "active",
        deactivated_at: isDeactivating ? new Date().toISOString() : null,
        deactivated_by: isDeactivating ? adminUser.id : null,
      })
      .eq("id", member.id);
    if (updateError) throw updateError;

    return json(request, {
      updated: true,
      status: isDeactivating ? "deactivated" : "active",
    });
  } catch (error) {
    return authErrorResponse(request, error);
  }
}
