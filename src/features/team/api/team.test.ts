import assert from "node:assert/strict"
import { test } from "vitest"
import { http, HttpResponse } from "msw"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers.ts"
import { server } from "../../../../tests/mocks/server.ts"
import { formatRoleLabel } from "../../../shared/lib/clinic-role.ts"
import { loadTeamDirectory, submitAccessRequest } from "./team.ts"

test("submitAccessRequest trims inputs and returns confirmation copy", async () => {
  let capturedBody: Record<string, unknown> | undefined
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/submit_clinic_access_request`, async ({ request }) => {
    capturedBody = (await request.json()) as Record<string, unknown>
    return HttpResponse.json({ outcome: "ok", submitted: true, message: "Submitted" })
  }))
  const message = await submitAccessRequest(
    { fullName: "  Dr. Asha  ", email: " asha@clinic.in ", designation: "  " },
  )
  assert.equal(message, "Submitted")
  assert.deepEqual(capturedBody, {
    p_full_name: "Dr. Asha",
    p_email: "asha@clinic.in",
  })
})

test("loadTeamDirectory fetches access requests and staff members in one request", async () => {
  let calls = 0
  server.use(http.post(`${TEST_SUPABASE_URL}/rest/v1/rpc/get_team_directory`, () => {
    calls++
    return HttpResponse.json({ requests: [{ id: "r1" }], members: [{ id: "u1" }] })
  }))
  const dir = await loadTeamDirectory()
  assert.equal(calls, 1)
  assert.equal(dir.requests.length, 1)
  assert.equal(dir.members.length, 1)
  assert.equal(formatRoleLabel("super_admin"), "Super Admin")
})
