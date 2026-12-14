import assert from "node:assert/strict"
import { test } from "vitest"
import {
  buildPatientSearchPatterns,
  classifyNewPatientPrefill,
  searchPatients,
  type PatientSearchAdapter,
} from "./patient-search.ts"

test("search patterns route identifiers to codes and text to token-AND name groups", () => {
  assert.equal(buildPatientSearchPatterns("   "), null)
  // Identifier path: digits/hyphens only -> codes only, never the name field.
  assert.deepEqual(
    buildPatientSearchPatterns("98765-43210"),
    { tokens: [{ codes: ["%9876543210%", "%919876543210%", "%+919876543210%", "%98765 43210%", "%91 98765 43210%", "%+91 98765 43210%", "%09876543210%", "%98765-43210%"] }] },
  )
  // Text path: one AND group per token (order-independent surname-first).
  assert.deepEqual(
    buildPatientSearchPatterns("Asha, (test)"),
    { tokens: [{ name: "%asha,%", codes: [] }, { name: "%(test)%", codes: [] }] },
  )
  assert.deepEqual(
    buildPatientSearchPatterns("srinivasan lakshmi"),
    { tokens: [{ name: "%srinivasan%", codes: [] }, { name: "%lakshmi%", codes: [] }] },
  )
  // Mixed alphanumeric token keeps SQL wildcards escaped; digits also code-match.
  assert.deepEqual(
    buildPatientSearchPatterns("50%_off\\"),
    { tokens: [{ name: "%50\\%\\_off\\\\%", codes: ["%50%"] }] },
  )
})

test("searchPatients handles limit+1 pagination only when paginate=true and query is empty", async () => {
  type SearchArgs = Parameters<PatientSearchAdapter["queryActivePatients"]>[0]
  const calls: SearchArgs[] = []
  const fakeAdapter: PatientSearchAdapter = {
    async queryActivePatients<T>(params: SearchArgs): Promise<T[]> {
      calls.push(params)
      return Array.from({ length: params.limit }, (_, i) => ({ id: String(i) })) as T[]
    },
    async countActivePatients() {
      return 50
    },
  }

  const paged = await searchPatients<{ id: string }>(
    { limit: 20, paginate: true, select: "id, full_name" },
    fakeAdapter
  )
  assert.equal(calls[0].limit, 21)
  assert.equal(calls[0].patterns, null)
  assert.equal(paged.hasMore, true)
  assert.equal(paged.rows.length, 20)

  const filtered = await searchPatients<{ id: string }>(
    { query: "OP 001", limit: 50, paginate: true },
    fakeAdapter
  )
  assert.equal(calls[1].limit, 50)
  assert.deepEqual(calls[1].patterns?.tokens, [
    { name: "%op%", codes: [] },
    { codes: ["%001%"] },
  ])
  assert.equal(filtered.hasMore, false)
  assert.equal(filtered.rows.length, 50)
})

test("classifyNewPatientPrefill routes phone, OP number, and name queries", () => {
  assert.equal(classifyNewPatientPrefill("   "), null)
  assert.deepEqual(classifyNewPatientPrefill("+91 98765 43210"), {
    field: "phone",
    value: "+91 98765 43210",
  })
  assert.deepEqual(classifyNewPatientPrefill("OP-204"), {
    field: "op_number",
    value: "OP-204",
  })
  assert.deepEqual(classifyNewPatientPrefill("Asha Rao"), {
    field: "full_name",
    value: "Asha Rao",
  })
})
