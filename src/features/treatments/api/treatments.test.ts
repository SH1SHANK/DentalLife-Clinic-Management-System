import assert from "node:assert/strict"
import { test } from "vitest"
import { getTodayInKolkata } from "@/shared/lib/date"
import { toTreatmentSaveRows } from "./treatments.ts"

test("toTreatmentSaveRows marks rows completed and keeps only the Other description", () => {
  const rows = toTreatmentSaveRows({
    selected: ["RCT", "Other"],
    otherDescription: "  Gum contouring  ",
    date: "2026-12-01",
  })

  assert.deepEqual(rows, [
    {
      treatment_type: "RCT",
      description: null,
      status: "completed",
      treatment_date: "2026-12-01",
    },
    {
      treatment_type: "Other",
      description: "Gum contouring",
      status: "completed",
      treatment_date: "2026-12-01",
    },
  ])
})

test("toTreatmentSaveRows falls back to today's Kolkata date", () => {
  const [row] = toTreatmentSaveRows({
    selected: ["Scaling"],
    otherDescription: "",
    date: "",
  })
  assert.equal(row?.treatment_date, getTodayInKolkata())
})

test("toTreatmentSaveRows is empty without a selection", () => {
  assert.deepEqual(
    toTreatmentSaveRows({ selected: [], otherDescription: "", date: "2026-12-01" }),
    [],
  )
})
