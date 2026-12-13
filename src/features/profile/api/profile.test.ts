import assert from "node:assert/strict"
import { HttpResponse, http } from "msw"
import { TEST_SUPABASE_URL } from "../../../../tests/mocks/handlers"
import { server } from "../../../../tests/mocks/server"
import { test } from "vitest"
import { supabaseProfileAdapter, updateUserProfile, uploadUserAvatar } from "./profile.ts"

test("uploadUserAvatar validates MIME and size and rolls back only the new object on profile failure", async () => {
  const removed: string[] = []
  const uploaded: string[] = []
  const adapter = {
    ...supabaseProfileAdapter,
    async updateUserRow() {
      throw new Error("DB error")
    },
    async uploadAvatarObject(path: string) {
      uploaded.push(path)
    },
    async confirmAvatarObject() {},
    async removeAvatarObjects(paths: string[]) {
      removed.push(...paths)
    },
  }
  const badFile = new File(["x"], "note.txt", { type: "text/plain" })
  const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "avatar.png", { type: "image/png" })
  assert.equal((await uploadUserAvatar("u-1", null, badFile, adapter)).ok, false)
  assert.equal((await uploadUserAvatar("u-1", null, oversized, adapter)).ok, false)
  assert.equal(uploaded.length, 0)

  const file = new File(["img"], "avatar.png", { type: "image/png" })
  await assert.rejects(uploadUserAvatar("u-1", "u-1/old.png", file, adapter), /DB error/)
  assert.deepEqual(removed, uploaded)
  assert.equal(removed.length, 1)
  assert.match(removed[0], /^u-1\/.+\.png$/)
  assert.notEqual(removed[0], "u-1/old.png")
})

test("profile persistence trims values and clears optional fields", async () => {
  await updateUserProfile("u-1", { fullName: " Dr Test ", phone: " ", designation: " Dentist " }, {
    ...supabaseProfileAdapter,
    async updateUserRow(id, fields) {
      assert.equal(id, "u-1")
      assert.deepEqual(fields, { full_name: "Dr Test", phone: null, designation: "Dentist" })
    },
  })
})

test("avatar storage rolls back when the profile update matches no rows", async () => {
  const removed: string[] = []
  server.use(http.patch(`${TEST_SUPABASE_URL}/rest/v1/staff`, () =>
    HttpResponse.json({ code: "PGRST116", message: "No matching profile" }, { status: 406 }),
  ))
  await assert.rejects(uploadUserAvatar("u-1", "u-1/old.png", new File(["img"], "avatar.png", {
    type: "image/png",
  }), {
    ...supabaseProfileAdapter,
    async uploadAvatarObject() {},
    async confirmAvatarObject() {},
    async removeAvatarObjects(paths) {
      removed.push(...paths)
    },
  }))
  assert.equal(removed.length, 1)
  assert.notEqual(removed[0], "u-1/old.png")
})
