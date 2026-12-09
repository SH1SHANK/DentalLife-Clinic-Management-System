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
    if (url.includes("/rest/v1/rpc/has_clinic_member_email")) {
      return jsonResponse(existingUser);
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
    if (url.includes("/rest/v1/clinic_members")) {
      return jsonResponse({
        user_id: "user-1",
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

const ACTOR_ID = "11111111-1111-1111-1111-111111111111";
const REQUEST_ID = "22222222-2222-2222-2222-222222222222";
const TARGET_ID = "33333333-3333-3333-3333-333333333333";

function post(body: Record<string, unknown>) {
  return new Request("https://example.supabase.co/functions/v1/administration", {
    method: "POST",
    headers: { Authorization: "Bearer actor-jwt", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function actorResponse(path: string) {
  if (path === "/auth/v1/user") return jsonResponse({ id: ACTOR_ID });
  if (path === "/rest/v1/clinic_members") {
    return jsonResponse({ user_id: ACTOR_ID, role: "admin", status: "active" });
  }
}

Deno.test("approval reserves before inviting and finalizes with the verified actor and original claim", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = async (input, init = {}) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      const actor = actorResponse(path);
      if (actor) return actor;
      calls.push(path);
      const body = JSON.parse(String(init.body));
      switch (path) {
        case "/rest/v1/rpc/admin_prepare_staff":
          if (body.p_actor_id !== ACTOR_ID || body.p_request_id !== REQUEST_ID) {
            throw new Error("Preparation must use the verified actor and request");
          }
          return jsonResponse({
            complete: false, claim_id: REQUEST_ID, user_id: null, send_invite: true,
            email: "priya@example.test", full_name: "Priya Sharma",
          });
        case "/auth/v1/invite":
          if (body.email !== "priya@example.test") throw new Error("Wrong invite recipient");
          return jsonResponse({ id: TARGET_ID });
        case "/rest/v1/rpc/admin_finish_staff":
          if (body.p_actor_id !== ACTOR_ID || body.p_claim_id !== REQUEST_ID || body.p_user_id !== TARGET_ID) {
            throw new Error("Finalization did not preserve the actor, claim and recipient");
          }
          return jsonResponse({ invited: true, user_id: TARGET_ID });
        default:
          return new Response("Unexpected request", { status: 500 });
      }
    };
    const res = await approveAccessRequest(post({ request_id: REQUEST_ID, p_actor_id: TARGET_ID }));
    const result = await res.json();
    if (res.status !== 200 || !result.approved || !result.invited || calls.length !== 3) {
      throw new Error("Approval did not preserve the reservation/invitation/finalization protocol");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("staff actions and rejection pass the verified actor and map transactional denials", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init = {}) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      const actor = actorResponse(path);
      if (actor) return actor;
      const body = JSON.parse(String(init.body));
      if (body.p_actor_id !== ACTOR_ID) throw new Error("Wrong transactional actor");
      if (path === "/rest/v1/rpc/admin_change_staff" && body.p_target_id === TARGET_ID) {
        return jsonResponse(
          { code: "PT403", message: "Super Admin access required" }, { status: 403 },
        );
      }
      if (path === "/rest/v1/rpc/admin_reject_access_request" && body.p_request_id === REQUEST_ID) {
        return jsonResponse({ rejected: true });
      }
      return new Response("Unexpected request", { status: 500 });
    };
    const denied = await manageStaff(post({ member_id: TARGET_ID, action: "promote_to_admin" }));
    const rejected = await rejectAccessRequest(post({ request_id: REQUEST_ID }));
    if (denied.status !== 403 || rejected.status !== 200 || !(await rejected.json()).rejected) {
      throw new Error("Transactional decisions did not reach the frontend");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});

Deno.test("account setup delegates profile fields without accepting a client-selected role", async () => {
  setupEnv();
  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init = {}) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      const actor = actorResponse(path);
      if (actor) return actor;
      const body = JSON.parse(String(init.body));
      if (path !== "/rest/v1/rpc/complete_account_setup_tx" ||
          body.p_actor_id !== ACTOR_ID || "role" in body || "status" in body) {
        return new Response("Unexpected request", { status: 500 });
      }
      return jsonResponse({ completed: true, role: "staff" });
    };
    const result = await completeAccountSetup(post({ full_name: "Priya Sharma", role: "super_admin" }));
    if (result.status !== 200 || (await result.json()).role !== "staff") {
      throw new Error("Account setup did not retain the authoritative role");
    }
  } finally {
    globalThis.fetch = prevFetch;
  }
});
