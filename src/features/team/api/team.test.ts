import assert from "node:assert/strict"
import { test } from "vitest"
import { http, HttpResponse } from "msw"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers.ts"
import { server } from "../../../../tests/mocks/server.ts"
import { formatRoleLabel } from "../../../shared/lib/clinic-role.ts"
import { loadTeamDirectory, submitAccessRequest } from "./team.ts"

test("submitAccessRequest trims inputs and returns confirmation copy", async () => {
  let capturedBody: Record<string, unknown> | undefined
  const message = await submitAccessRequest(
    { fullName: "  Dr. Asha  ", email: " asha@clinic.in ", designation: "  " },
    {
      async invokeFunction<T>(_name: string, options?: { body?: Record<string, unknown> }) {
        capturedBody = options?.body
        return { message: "Submitted" } as T
      },
    },
  )
  assert.equal(message, "Submitted")
  assert.deepEqual(capturedBody, {
    full_name: "Dr. Asha",
    email: "asha@clinic.in",
    designation: undefined,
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
