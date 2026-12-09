import assert from "node:assert/strict"
import { test } from "vitest"
import {
  buildPatientSearchFilter,
  classifyNewPatientPrefill,
  searchPatients,
  type PatientSearchAdapter,
} from "../../src/lib/patient-search.ts"

test("buildPatientSearchFilter normalizes spaces and dashes for OP/phone and escapes PostgREST delimiters", () => {
  assert.equal(buildPatientSearchFilter("   "), null)
  assert.equal(
    buildPatientSearchFilter("98765-43210"),
    "full_name.ilike.%98765-43210%,op_number.ilike.%9876543210%,phone.ilike.%9876543210%,phone_secondary.ilike.%9876543210%"
  )
  assert.equal(
    buildPatientSearchFilter("Asha, (test)"),
    "full_name.ilike.%Asha   test%,op_number.ilike.%Asha  test%,phone.ilike.%Asha  test%,phone_secondary.ilike.%Asha  test%"
  )
  assert.equal(
    buildPatientSearchFilter("50%_off\\"),
    "full_name.ilike.%50\\%\\_off\\\\%,op_number.ilike.%50\\%\\_off\\\\%,phone.ilike.%50\\%\\_off\\\\%,phone_secondary.ilike.%50\\%\\_off\\\\%"
  )
})

test("searchPatients handles limit+1 pagination only when paginate=true and query is empty", async () => {
  const calls: Array<{ select: string; limit: number; orFilter: string | null }> = []
  const fakeAdapter: PatientSearchAdapter = {
    async queryActivePatients<T>(params: {
      select: string
      limit: number
      orFilter: string | null
    }): Promise<T[]> {
      calls.push(params)
      return Array.from({ length: params.limit }, (_, i) => ({ id: String(i) })) as T[]
    },
  }

  const paged = await searchPatients<{ id: string }>(
    { limit: 20, paginate: true, select: "id, full_name" },
    fakeAdapter
  )
  assert.equal(calls[0].limit, 21)
  assert.equal(calls[0].orFilter, null)
  assert.equal(paged.hasMore, true)
  assert.equal(paged.rows.length, 20)

  const filtered = await searchPatients<{ id: string }>(
    { query: "OP 001", limit: 50, paginate: true },
    fakeAdapter
  )
  assert.equal(calls[1].limit, 50)
  assert.match(calls[1].orFilter ?? "", /op_number\.ilike\.%OP001%/)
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
