import { HttpResponse, http } from "msw"

export const TEST_SUPABASE_URL = "http://127.0.0.1:28744"

export const EMPTY_DASHBOARD = {
  todayRows: [],
  upcomingRows: [],
  upcomingCount: 0,
  activePatients: 0,
  registeredThisWeek: 0,
  recentRegistrations: [],
  pendingAccess: null,
  pendingAccessCount: 0,
}

export const defaultHandlers = [
  http.get(`${TEST_SUPABASE_URL}/auth/v1/user`, () =>
    HttpResponse.json({
      id: "user-staff-1",
      email: "staff@dentallife.test",
      app_metadata: {},
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-12-09T00:00:00.000Z",
    }),
  ),
  http.post(`${TEST_SUPABASE_URL}/auth/v1/logout`, () =>
    new HttpResponse(null, { status: 204 }),
  ),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_clinic_access`, () =>
    HttpResponse.json([
      {
        clinic_id: "00000000-0000-0000-0000-000000000001",
        role: "staff",
        member_status: "active",
        full_name: "Dr. Asha Rao",
        designation: "Dentist",
        access_request_status: null,
      },
    ]),
  ),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/record_login_activity`, () => HttpResponse.json(null)),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_dashboard_snapshot`, () => HttpResponse.json(EMPTY_DASHBOARD)),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/patients`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/appointments`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/treatments`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/treatments`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
    HttpResponse.json([]),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/clinic_members`, () =>
    HttpResponse.json([]),
  ),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_team_directory`, () =>
    HttpResponse.json({ requests: [], members: [] }),
  ),
]
