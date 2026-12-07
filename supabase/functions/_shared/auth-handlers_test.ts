import {
  approveAccessRequest,
  completeAccountSetup,
  listAccessRequests,
  manageStaff,
  rejectAccessRequest,
  submitAccessRequest,
} from "./auth-handlers.ts";

const TEST_ENV: Record<string, string> = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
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

Deno.test("submitAccessRequest validates input and avoids leaking existing accounts", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let existingUser = false;
  let inserted = false;

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");
    if (url.includes("/rest/v1/access_requests")) {
      if (method === "HEAD") {
        return new Response(null, { status: 200, headers: { "content-range": "0-0/0" } });
      }
      if (method === "GET") return jsonResponse(null);
      if (method === "POST") {
        inserted = true;
        return new Response(null, { status: 201 });
      }
    }
    if (url.includes("/rest/v1/users")) {
      return jsonResponse(existingUser ? { id: "u-1" } : null);
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const bad = await submitAccessRequest(
      new Request("https://example.supabase.co/functions/v1/submit-access-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: "A", email: "bad-email" }),
      }),
    );
    if (bad.status !== 400) throw new Error(`Expected 400, got ${bad.status}`);

    existingUser = true;
    const dupRes = await submitAccessRequest(
      new Request("https://example.supabase.co/functions/v1/submit-access-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: "Existing Staff",
          email: "staff@example.test",
        }),
      }),
    );
    if (dupRes.status !== 200 || inserted) {
      throw new Error("Existing user should return generic 200 without inserting");
    }

    existingUser = false;
    const okRes = await submitAccessRequest(
      new Request("https://example.supabase.co/functions/v1/submit-access-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: "Priya Sharma",
          email: "priya@example.test",
          designation: "Receptionist",
        }),
      }),
    );
    if (okRes.status !== 200 || !inserted) {
      throw new Error("Valid request should return 200 and insert row");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("admin-only endpoints reject unauthenticated, staff, and deactivated callers", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let memberRole = "staff";
  let memberStatus = "active";

  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes("/auth/v1/user")) return jsonResponse({ id: "user-1" });
    if (url.includes("/rest/v1/users")) {
      return jsonResponse({
        id: "user-1",
        role: memberRole,
        status: memberStatus,
      });
    }
    return jsonResponse([]);
  };

  try {
    const unauth = await listAccessRequests(
      new Request("https://example.supabase.co/functions/v1/list-access-requests"),
    );
    if (unauth.status !== 401) throw new Error(`Expected 401, got ${unauth.status}`);

    const staffRes = await listAccessRequests(
      new Request("https://example.supabase.co/functions/v1/list-access-requests", {
        headers: { Authorization: "Bearer staff-jwt" },
      }),
    );
    if (staffRes.status !== 403) throw new Error(`Expected 403 for staff, got ${staffRes.status}`);

    memberRole = "admin";
    memberStatus = "deactivated";
    const deactivatedRes = await listAccessRequests(
      new Request("https://example.supabase.co/functions/v1/list-access-requests", {
        headers: { Authorization: "Bearer deactivated-jwt" },
      }),
    );
    if (deactivatedRes.status !== 403) {
      throw new Error(`Expected 403 for deactivated, got ${deactivatedRes.status}`);
    }

    memberStatus = "active";
    const adminRes = await listAccessRequests(
      new Request("https://example.supabase.co/functions/v1/list-access-requests", {
        headers: { Authorization: "Bearer admin-jwt" },
      }),
    );
    if (adminRes.status !== 200) throw new Error(`Expected 200 for admin, got ${adminRes.status}`);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("approveAccessRequest invites staff, creates user & membership, and marks approved", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let invitedEmail = "";
  let createdRole = "";
  let updatedStatus = "";

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");

    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "11111111-1111-1111-1111-111111111111" });
    }
    if (url.includes("/rest/v1/users")) {
      if (method === "GET") {
        if (url.includes("id=eq.")) {
          return jsonResponse({
            id: "11111111-1111-1111-1111-111111111111",
            role: "admin",
            status: "active",
          });
        }
        return jsonResponse(null);
      }
      if (method === "POST") {
        const body = JSON.parse(String(init.body)) as { role: string };
        createdRole = body.role;
        return new Response(null, { status: 201 });
      }
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return new Response(null, { status: 201 });
    }
    if (url.includes("/rest/v1/access_requests")) {
      if (method === "GET") {
        return jsonResponse({
          id: "22222222-2222-2222-2222-222222222222",
          clinic_id: "00000000-0000-0000-0000-000000000001",
          full_name: "Priya Sharma",
          email: "priya@example.test",
          designation: "Receptionist",
          status: "pending",
        });
      }
      if (method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { status: string };
        updatedStatus = body.status;
        return jsonResponse({ id: "22222222-2222-2222-2222-222222222222" });
      }
    }
    if (url.includes("/auth/v1/admin/users")) {
      return jsonResponse({ users: [] });
    }
    if (url.includes("/auth/v1/invite")) {
      const body = JSON.parse(String(init.body)) as { email: string };
      invitedEmail = body.email;
      return jsonResponse({ id: "33333333-3333-3333-3333-333333333333" });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const res = await approveAccessRequest(
      new Request("https://example.supabase.co/functions/v1/approve-access-request", {
        method: "POST",
        headers: {
          Authorization: "Bearer admin-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          request_id: "22222222-2222-2222-2222-222222222222",
        }),
      }),
    );
    if (
      res.status !== 200 ||
      invitedEmail !== "priya@example.test" ||
      createdRole !== "staff" ||
      updatedStatus !== "approved"
    ) {
      throw new Error("Approval workflow did not invite, add staff, and approve");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("hierarchical role management enforces Super Admin vs Admin boundaries", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let callerRole: "super_admin" | "admin" = "admin";
  let targetRole: "super_admin" | "admin" | "staff" = "staff";
  let lastRoleUpdate: string = "";
  let lastStatusUpdate: string = "";
  let rejectedStatus: string = "";

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");

    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "11111111-1111-1111-1111-111111111111" });
    }
    if (url.includes("/rest/v1/users")) {
      if (method === "GET") {
        if (url.includes("id=eq.11111111-1111-1111-1111-111111111111")) {
          return jsonResponse({
            id: "11111111-1111-1111-1111-111111111111",
            role: callerRole,
            status: "active",
          });
        }
        return jsonResponse({
          id: "55555555-5555-5555-5555-555555555555",
          role: targetRole,
          status: "active",
        });
      }
      if (method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { role?: string; status?: string };
        if (body.role) lastRoleUpdate = body.role;
        if (body.status) lastStatusUpdate = body.status;
        return new Response(null, { status: 204 });
      }
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return new Response(null, { status: 204 });
    }
    if (url.includes("/auth/v1/admin/users/55555555-5555-5555-5555-555555555555")) {
      return jsonResponse({ id: "55555555-5555-5555-5555-555555555555" });
    }
    if (url.includes("/rest/v1/access_requests")) {
      if (method === "GET") {
        return jsonResponse({
          id: "22222222-2222-2222-2222-222222222222",
          status: "pending",
        });
      }
      if (method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { status: string };
        rejectedStatus = body.status;
        return jsonResponse({ id: "22222222-2222-2222-2222-222222222222" });
      }
    }
    return new Response("Not found", { status: 404 });
  };

  const postAction = (body: Record<string, unknown>) =>
    manageStaff(
      new Request("https://example.supabase.co/functions/v1/manage-staff", {
        method: "POST",
        headers: {
          Authorization: "Bearer caller-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );

  try {
    const rejRes = await rejectAccessRequest(
      new Request("https://example.supabase.co/functions/v1/reject-access-request", {
        method: "POST",
        headers: {
          Authorization: "Bearer caller-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          request_id: "22222222-2222-2222-2222-222222222222",
        }),
      }),
    );
    if (rejRes.status !== 200 || rejectedStatus !== "rejected") {
      throw new Error("Expected request rejection to succeed");
    }

    // Admin cannot promote staff to admin (403)
    callerRole = "admin";
    targetRole = "staff";
    const adminPromote = await postAction({
      action: "promote_to_admin",
      member_id: "55555555-5555-5555-5555-555555555555",
    });
    if (adminPromote.status !== 403) {
      throw new Error(`Admin should not promote to admin, got ${adminPromote.status}`);
    }

    // Admin cannot deactivate another Admin (403)
    targetRole = "admin";
    const adminDeactivateAdmin = await postAction({
      action: "deactivate",
      member_id: "55555555-5555-5555-5555-555555555555",
    });
    if (adminDeactivateAdmin.status !== 403) {
      throw new Error(`Admin should not deactivate admin, got ${adminDeactivateAdmin.status}`);
    }

    // Super Admin cannot modify Super Admin (400)
    callerRole = "super_admin";
    targetRole = "super_admin";
    const modSuper = await postAction({
      action: "deactivate",
      member_id: "55555555-5555-5555-5555-555555555555",
    });
    if (modSuper.status !== 400) {
      throw new Error("Super Admin account must be protected");
    }

    // Super Admin promotes staff to admin, demotes admin to staff, and deactivates admin
    targetRole = "staff";
    const promoteRes = await postAction({
      action: "promote_to_admin",
      member_id: "55555555-5555-5555-5555-555555555555",
    });
    if (promoteRes.status !== 200 || lastRoleUpdate !== "admin") {
      throw new Error("Super Admin promotion failed");
    }

    lastRoleUpdate = "";
    targetRole = "admin";
    const demoteRes = await postAction({
      action: "demote_to_staff",
      member_id: "55555555-5555-5555-5555-555555555555",
    });
    if (demoteRes.status !== 200 || lastRoleUpdate !== "staff") {
      throw new Error("Super Admin demotion failed");
    }

    const deactAdminRes = await postAction({
      action: "deactivate",
      member_id: "55555555-5555-5555-5555-555555555555",
    });
    if (deactAdminRes.status !== 200 || lastStatusUpdate !== "deactivated") {
      throw new Error("Super Admin deactivation of Admin failed");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("completeAccountSetup updates active user's profile without altering role", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  let patchedBody: Record<string, unknown> | null = null;

  globalThis.fetch = async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init.method ?? "GET");

    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "11111111-1111-1111-1111-111111111111" });
    }
    if (url.includes("/rest/v1/users")) {
      if (method === "GET") {
        return jsonResponse({
          id: "11111111-1111-1111-1111-111111111111",
          role: "staff",
          status: "active",
        });
      }
      if (method === "PATCH") {
        patchedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonResponse({
          id: "11111111-1111-1111-1111-111111111111",
          full_name: "Priya Sharma",
          role: "staff",
          status: "active",
        });
      }
    }
    if (url.includes("/rest/v1/clinic_members")) {
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  };

  try {
    const res = await completeAccountSetup(
      new Request("https://example.supabase.co/functions/v1/complete-account-setup", {
        method: "POST",
        headers: {
          Authorization: "Bearer staff-jwt",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: "Priya Sharma",
          phone: "+919876543210",
          designation: "Receptionist",
          role: "super_admin",
        }),
      }),
    );
    if (
      res.status !== 200 ||
      !patchedBody ||
      "role" in patchedBody ||
      "status" in patchedBody
    ) {
      throw new Error("completeAccountSetup must never accept client role or status");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});
