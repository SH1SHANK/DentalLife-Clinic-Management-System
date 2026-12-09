import assert from "node:assert/strict"
import { test } from "vitest"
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

test("loadTeamDirectory fetches access requests and staff members together", async () => {
  const dir = await loadTeamDirectory({
    async invokeFunction<T>(name: string) {
      if (name === "list-access-requests") return { requests: [{ id: "r1" }] } as T
      return { members: [{ id: "u1" }] } as T
    },
  })
  assert.equal(dir.requests.length, 1)
  assert.equal(dir.members.length, 1)
  assert.equal(formatRoleLabel("super_admin"), "Super Admin")
})
