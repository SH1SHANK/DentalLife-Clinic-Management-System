import assert from "node:assert/strict"
import { test } from "vitest"
import {
  buildPatientSearchPatterns,
  classifyNewPatientPrefill,
  searchPatients,
  type PatientSearchAdapter,
} from "./patient-search.ts"

test("search patterns normalize OP/phone separators and escape SQL wildcards", () => {
  assert.equal(buildPatientSearchPatterns("   "), null)
  assert.deepEqual(
    buildPatientSearchPatterns("98765-43210"),
    { name: "%98765-43210%", codes: ["%9876543210%", "%919876543210%", "%+919876543210%", "%98765 43210%", "%91 98765 43210%", "%+91 98765 43210%", "%09876543210%", "%98765-43210%"] },
  )
  assert.deepEqual(
    buildPatientSearchPatterns("Asha, (test)"),
    { name: "%Asha, (test)%", codes: ["%Asha,(test)%", "%Asha, (test)%"] },
  )
  assert.deepEqual(
    buildPatientSearchPatterns("50%_off\\"),
    { name: "%50\\%\\_off\\\\%", codes: ["%50\\%\\_off\\\\%"] },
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
  assert.deepEqual(calls[1].patterns?.codes, ["%OP001%", "%OP 001%"])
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
