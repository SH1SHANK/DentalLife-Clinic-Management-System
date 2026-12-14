import assert from "node:assert/strict"
import { test } from "vitest"
import { http, HttpResponse } from "msw"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers.ts"
import { server } from "../../../../tests/mocks/server.ts"
import { formatRoleLabel } from "../../../shared/lib/clinic-role.ts"
import { loadTeamDirectory, submitAccessRequest } from "./team.ts"

test("submitAccessRequest trims inputs and returns confirmation copy", async () => {
  let capturedBody: Record<string, unknown> | undefined
  server.use(http.post(`${TEST_SUPABASE_URL}/functions/v1/submit-access-request`, async ({ request }) => {
    capturedBody = (await request.json()) as Record<string, unknown>
    return HttpResponse.json({ outcome: "ok", message: "Submitted" })
  }))
  const message = await submitAccessRequest(
    { fullName: "  Dr. Asha  ", email: " asha@clinic.in ", designation: "  ", message: "  Joining the front desk  " },
  )
  assert.equal(message, "Submitted")
  // Password-free by design: credentials are created during onboarding.
  assert.deepEqual(capturedBody, {
    full_name: "Dr. Asha",
    email: "asha@clinic.in",
    message: "Joining the front desk",
  })
  assert.equal("password" in (capturedBody ?? {}), false)
})

test("loadTeamDirectory fetches access requests and staff members", async () => {
  let calls = 0
  server.use(
    http.get(`${TEST_SUPABASE_URL}/rest/v1/staff`, () => {
      calls++
      return HttpResponse.json([{ id: "u1" }])
    }),
    http.get(`${TEST_SUPABASE_URL}/rest/v1/access_requests`, () => {
      calls++
      return HttpResponse.json([{ id: "r1" }])
    }),
  )
  const dir = await loadTeamDirectory()
  assert.equal(calls, 2)
  assert.equal(dir.requests.length, 1)
  assert.equal(dir.members.length, 1)
  assert.equal(formatRoleLabel("super_admin"), "Super Admin")
})
