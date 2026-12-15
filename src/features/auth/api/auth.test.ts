import assert from "node:assert/strict"
import { test } from "vitest"
import { makeSession } from "../../../../tests/helpers/fixtures"
import { mapAuthError } from "../model/errors.ts"
import {
  changeUserPassword,
  resolveClinicAccess,
  supabaseAuthAdapter,
} from "./auth.ts"

test("mapAuthError translates rate limits, invalid credentials, and bans", () => {
  assert.match(mapAuthError("Rate limit exceeded", 429), /Too many sign-in attempts/)
  assert.match(mapAuthError("Invalid login credentials"), /incorrect/)
  assert.match(mapAuthError("User is banned"), /deactivated/)
  assert.match(mapAuthError("Session from the future"), /device date or time/)
})

test("an empty access RPC result returns an unlinked state", async () => {
  const access = await resolveClinicAccess(makeSession("staff", "staff@clinic.test"), {
    ...supabaseAuthAdapter,
    rpcClinicAccess: async () => null,
  })
  assert.equal(access.email, "staff@clinic.test")
  assert.equal(access.role, null)
  assert.equal(access.access_request_status, "none")
})

test("profile password change rejects incorrect current credentials before updating", async () => {
  let updated = false
  const result = await changeUserPassword("doc@clinic.in", "wrong", "newpass123", {
    ...supabaseAuthAdapter,
    async signInWithPassword() {
      return { message: "Invalid login credentials" }
    },
    async updateAuthUser() {
      updated = true
      return null
    },
  })
  assert.equal(result.ok, false)
  assert.equal(updated, false)
})

