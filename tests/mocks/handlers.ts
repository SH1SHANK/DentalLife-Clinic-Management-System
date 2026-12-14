import { HttpResponse, http } from "msw"

export const TEST_SUPABASE_URL = "http://127.0.0.1:28744"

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
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/current_staff_access`, () =>
    HttpResponse.json([
      {
        role: "staff",
        member_status: "active",
        full_name: "Dr. Asha Rao",
        designation: "Dentist",
        access_request_status: null,
      },
    ]),
  ),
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
  http.head(`${TEST_SUPABASE_URL}/rest/v1/visits`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/visits`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () =>
    HttpResponse.json([]),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/staff`, () =>
    HttpResponse.json([]),
  ),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/clinic_settings`, ({ request }) => {
    const row = {
      id: 1,
      clinic_name: "DentalLife",
      email: "clinic@dentallife.test",
      phone: "+919800000000",
      opening_time: "09:00:00",
      closing_time: "20:00:00",
      working_days: [1, 2, 3, 4, 5, 6],
      slot_interval_minutes: 15,
      allow_out_of_hours: false,
      updated_by: "user-staff-1",
      updated_at: "2026-12-09T00:00:00.000Z",
    }
    // PostgREST .single() requests a singular object response.
    return request.headers.get("Accept")?.includes("vnd.pgrst.object")
      ? HttpResponse.json(row)
      : HttpResponse.json([row])
  }),
  http.get(`${TEST_SUPABASE_URL}/rest/v1/clinic_invitations`, () =>
    HttpResponse.json([]),
  ),
  http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/list_admin_activity`, () =>
    HttpResponse.json([]),
  ),
  http.head(`${TEST_SUPABASE_URL}/rest/v1/clinic_settings`, () =>
    new HttpResponse(null, { status: 200, headers: { "content-range": "0-0/0" } }),
  ),
]
