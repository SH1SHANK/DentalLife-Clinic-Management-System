import assert from "node:assert/strict"
import { test } from "vitest"
import {
  changeUserPassword,
  formatRoleLabel,
  loadTeamDirectory,
  mapAuthError,
  resolveClinicAccess,
  submitAccessRequest,
  uploadUserAvatar,
  verifyInviteLink,
  type ClinicAuthAdapter,
} from "../../src/lib/clinic-auth.ts"

function makeAdapter(overrides: Partial<ClinicAuthAdapter> = {}): ClinicAuthAdapter {
  return {
    async rpcClinicAccess() {
      return null
    },
    async invokeFunction<T>() {
      return {} as T
    },
    async signInWithPassword() {
      return null
    },
    async resetPasswordForEmail() {
      return null
    },
    async updateAuthUser() {
      return null
    },
    async verifyOtp() {
      return null
    },
    async getSessionEmail() {
      return { hasSession: false, email: null }
    },
    async getCurrentUserId() {
      return "u-1"
    },
    async fetchUserProfile() {
      return null
    },
    async updateUserRow() {},
    async createAvatarSignedUrl() {
      return null
    },
    async uploadAvatarObject() {},
    async removeAvatarObjects() {},
    ...overrides,
  }
}

test("mapAuthError translates rate limits, invalid credentials, and bans", () => {
  assert.match(mapAuthError("Rate limit exceeded", 429), /Too many sign-in attempts/)
  assert.match(mapAuthError("Invalid login credentials"), /incorrect/)
  assert.match(mapAuthError("User is banned"), /deactivated/)
})

test("resolveClinicAccess returns fallback unlinked state when RPC returns null", async () => {
  const access = await resolveClinicAccess("staff@clinic.test", makeAdapter())
  assert.equal(access.email, "staff@clinic.test")
  assert.equal(access.role, null)
  assert.equal(access.access_request_status, "none")
})

test("submitAccessRequest trims inputs and returns confirmation copy", async () => {
  let capturedBody: Record<string, unknown> | undefined
  const msg = await submitAccessRequest(
    { fullName: "  Dr. Asha  ", email: " asha@clinic.in ", designation: "  " },
    makeAdapter({
      async invokeFunction<T>(_name: string, options?: { body?: Record<string, unknown> }) {
        capturedBody = options?.body
        return { message: "Submitted" } as T
      },
    })
  )
  assert.equal(msg, "Submitted")
  assert.deepEqual(capturedBody, {
    full_name: "Dr. Asha",
    email: "asha@clinic.in",
    designation: undefined,
  })
})

test("loadTeamDirectory fetches access requests and staff members together", async () => {
  const dir = await loadTeamDirectory(
    makeAdapter({
      async invokeFunction<T>(name: string) {
        if (name === "list-access-requests") return { requests: [{ id: "r1" }] } as T
        return { members: [{ id: "u1" }] } as T
      },
    })
  )
  assert.equal(dir.requests.length, 1)
  assert.equal(dir.members.length, 1)
  assert.equal(formatRoleLabel("super_admin"), "Super Admin")
})

test("uploadUserAvatar validates MIME/size and rolls back storage upload on DB failure", async () => {
  const badFile = new File(["x"], "note.txt", { type: "text/plain" })
  const badRes = await uploadUserAvatar("u-1", null, badFile, makeAdapter())
  assert.equal(badRes.ok, false)

  const removed: string[] = []
  const goodFile = new File(["img"], "avatar.png", { type: "image/png" })
  await assert.rejects(() =>
    uploadUserAvatar(
      "u-1",
      "u-1/old.png",
      goodFile,
      makeAdapter({
        async updateUserRow() {
          throw new Error("DB error")
        },
        async removeAvatarObjects(paths) {
          removed.push(...paths)
        },
      })
    )
  )
  assert.equal(removed.length, 1)
  assert.match(removed[0], /^u-1\/.+\.png$/)
})

test("verifyInviteLink handles OTP verification and hash errors", async () => {
  const errRes = await verifyInviteLink("", "#error_description=Expired", makeAdapter())
  assert.equal(errRes.ok, false)

  const okRes = await verifyInviteLink(
    "?token_hash=abc&type=invite",
    "",
    makeAdapter({
      async verifyOtp() {
        return { email: "newstaff@clinic.in" }
      },
    })
  )
  assert.deepEqual(okRes, { ok: true, email: "newstaff@clinic.in" })
})

test("changeUserPassword rejects wrong current password before updating", async () => {
  let updated = false
  const res = await changeUserPassword(
    "doc@clinic.in",
    "wrong",
    "newpass123",
    makeAdapter({
      async signInWithPassword() {
        return { message: "Invalid login credentials" }
      },
      async updateAuthUser() {
        updated = true
        return null
      },
    })
  )
  assert.equal(res.ok, false)
  assert.equal(updated, false)
})
