import assert from "node:assert/strict"
import { test } from "vitest"
import { makeSession } from "../../../../tests/helpers/fixtures"
import { mapAuthError } from "../model/errors.ts"
import {
  changeUserPassword,
  completeInvitedAccountSetup,
  resolveClinicAccess,
  supabaseAuthAdapter,
  verifyInviteLink,
} from "./auth.ts"

test("mapAuthError translates rate limits, invalid credentials, and bans", () => {
  assert.match(mapAuthError("Rate limit exceeded", 429), /Too many sign-in attempts/)
  assert.match(mapAuthError("Invalid login credentials"), /incorrect/)
  assert.match(mapAuthError("User is banned"), /deactivated/)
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

test("invite links validate OTP type, verify once and surface hash errors", async () => {
  let calls = 0
  const adapter = {
    ...supabaseAuthAdapter,
    async verifyOtp() {
      calls++
      return { email: "newstaff@clinic.in" }
    },
  }
  assert.equal((await verifyInviteLink("", "#error_description=Expired", adapter)).ok, false)
  assert.equal((await verifyInviteLink("?token_hash=abc&type=unknown", "", adapter)).ok, false)
  assert.deepEqual(await verifyInviteLink("?token_hash=abc&type=invite", "", adapter), {
    ok: true,
    email: "newstaff@clinic.in",
  })
  assert.equal(calls, 1)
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

test("account setup does not change credentials after the invitation identity switches", async () => {
  let updated = false
  const result = await completeInvitedAccountSetup({
    fullName: "Synthetic Staff",
    invitedEmail: "invited@example.com",
    password: "SyntheticPassword123",
  }, {
    ...supabaseAuthAdapter,
    async getSessionEmail() {
      return { userId: "other-user", email: "other@example.com" }
    },
    async updateAuthUser() {
      updated = true
      return null
    },
  })
  assert.equal(result.ok, false)
  assert.equal(updated, false)
})
