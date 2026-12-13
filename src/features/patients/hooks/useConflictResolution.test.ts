import { renderHook, act } from "@testing-library/react"
import { describe, expect, test } from "vitest"
import { useConflictResolution } from "./useConflictResolution.ts"
import type { PatientRow, PatientConflictSnapshot } from "../api/patients.ts"
import type { PatientFormValues } from "../model/patient-form.ts"

function makePatientRow(overrides: Partial<PatientRow> = {}): PatientRow {
  return {
    id: "p-1",
    op_number: "OP-01",
    full_name: "Original Name",
    date_of_birth: null,
    legacy_age_years: 30,
    legacy_age_recorded_at: null,
    sex: "Female",
    phone: "+919800000001",
    phone_secondary: null,
    email: "original@example.com",
    address: null,
    blood_group: "O+",
    medical_alerts: null,
    general_notes: null,
    archived_at: null,
    created_at: "2026-12-09T00:00:00+05:30",
    revision: 1,
    ...overrides,
  }
}

function makeCurrentSnapshot(overrides: Partial<PatientConflictSnapshot> = {}): PatientConflictSnapshot {
  return {
    op_number: "OP-01",
    full_name: "Original Name",
    date_of_birth: null,
    legacy_age_years: 30,
    legacy_age_recorded_at: null,
    sex: "Female",
    phone: "+919800000001",
    phone_secondary: null,
    email: "original@example.com",
    address: null,
    blood_group: "O+",
    medical_alerts: null,
    general_notes: null,
    archived_at: null,
    created_at: "2026-12-09T00:00:00+05:30",
    ...overrides,
  }
}

function makeLocalValues(overrides: Partial<PatientFormValues> = {}): PatientFormValues {
  return {
    op_number: "OP-01",
    full_name: "Original Name",
    date_of_birth: "",
    sex: "Female",
    phone: "+919800000001",
    phone_secondary: "",
    email: "original@example.com",
    address: "",
    blood_group: "O+",
    medical_alerts: "",
    general_notes: "",
    ...overrides,
  }
}

describe("useConflictResolution", () => {
  test("returns no conflicts when original and current are null", () => {
    const { result } = renderHook(() =>
      useConflictResolution({
        original: null,
        current: null,
        local: makeLocalValues(),
      }),
    )

    expect(result.current.conflicts).toEqual([])
    expect(result.current.hasConflicts).toBe(false)
  })

  test("returns no conflicts when only the database changed", () => {
    const original = makePatientRow({ phone: "+919800000001" })
    const current = makeCurrentSnapshot({ phone: "+919800000002" })
    const local = makeLocalValues({ phone: "+919800000001" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    expect(result.current.conflicts).toEqual([])
    expect(result.current.hasConflicts).toBe(false)
  })

  test("returns no conflicts when only the user changed", () => {
    const original = makePatientRow({ phone: "+919800000001" })
    const current = makeCurrentSnapshot({ phone: "+919800000001" })
    const local = makeLocalValues({ phone: "+919800000002" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    expect(result.current.conflicts).toEqual([])
    expect(result.current.hasConflicts).toBe(false)
  })

  test("detects a conflict when both database and user changed the same field", () => {
    const original = makePatientRow({ phone: "+919800000001" })
    const current = makeCurrentSnapshot({ phone: "+919800000002" })
    const local = makeLocalValues({ phone: "+919800000003" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    expect(result.current.hasConflicts).toBe(true)
    expect(result.current.conflicts).toHaveLength(1)
    expect(result.current.conflicts[0]).toMatchObject({
      field: "phone",
      label: "Phone",
      original: "+919800000001",
      current: "+919800000002",
      local: "+919800000003",
    })
  })

  test("does not conflict when database and user changed to the same value", () => {
    const original = makePatientRow({ phone: "+919800000001" })
    const current = makeCurrentSnapshot({ phone: "+919800000002" })
    const local = makeLocalValues({ phone: "+919800000002" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    expect(result.current.conflicts).toEqual([])
    expect(result.current.hasConflicts).toBe(false)
  })

  test("detects multiple conflicts across different fields", () => {
    const original = makePatientRow({
      phone: "+919800000001",
      email: "original@example.com",
    })
    const current = makeCurrentSnapshot({
      phone: "+919800000002",
      email: "current@example.com",
    })
    const local = makeLocalValues({
      phone: "+919800000003",
      email: "local@example.com",
    })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    expect(result.current.hasConflicts).toBe(true)
    expect(result.current.conflicts).toHaveLength(2)
    const fields = result.current.conflicts.map((c) => c.field).sort()
    expect(fields).toEqual(["email", "phone"])
  })

  test("resolve updates a single field resolution", () => {
    const original = makePatientRow({ phone: "+919800000001" })
    const current = makeCurrentSnapshot({ phone: "+919800000002" })
    const local = makeLocalValues({ phone: "+919800000003" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    act(() => {
      result.current.resolve("phone", "+919800000002")
    })

    const resolved = result.current.getResolvedValues()
    expect(resolved.phone).toBe("+919800000002")
  })

  test("resolveAll with keep_local resolves all conflicts with local values", () => {
    const original = makePatientRow({
      phone: "+919800000001",
      email: "original@example.com",
    })
    const current = makeCurrentSnapshot({
      phone: "+919800000002",
      email: "current@example.com",
    })
    const local = makeLocalValues({
      phone: "+919800000003",
      email: "local@example.com",
    })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    act(() => {
      result.current.resolveAll("keep_local")
    })

    const resolved = result.current.getResolvedValues()
    expect(resolved.phone).toBe("+919800000003")
    expect(resolved.email).toBe("local@example.com")
  })

  test("resolveAll with keep_current resolves all conflicts with current values", () => {
    const original = makePatientRow({
      phone: "+919800000001",
      email: "original@example.com",
    })
    const current = makeCurrentSnapshot({
      phone: "+919800000002",
      email: "current@example.com",
    })
    const local = makeLocalValues({
      phone: "+919800000003",
      email: "local@example.com",
    })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    act(() => {
      result.current.resolveAll("keep_current")
    })

    const resolved = result.current.getResolvedValues()
    expect(resolved.phone).toBe("+919800000002")
    expect(resolved.email).toBe("current@example.com")
  })

  test("getResolvedValues preserves non-conflicting local changes", () => {
    const original = makePatientRow({
      phone: "+919800000001",
      email: "original@example.com",
    })
    const current = makeCurrentSnapshot({
      phone: "+919800000002",
      email: "original@example.com",
    })
    const local = makeLocalValues({
      phone: "+919800000001",
      email: "local@example.com",
      full_name: "New Name",
    })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    const resolved = result.current.getResolvedValues()
    expect(resolved.phone).toBe("+919800000002")
    expect(resolved.email).toBe("local@example.com")
    expect(resolved.full_name).toBe("New Name")
  })

  test("getResolvedValues applies explicit resolutions over local values", () => {
    const original = makePatientRow({ phone: "+919800000001" })
    const current = makeCurrentSnapshot({ phone: "+919800000002" })
    const local = makeLocalValues({ phone: "+919800000003" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    act(() => {
      result.current.resolve("phone", "+919800000099")
    })

    const resolved = result.current.getResolvedValues()
    expect(resolved.phone).toBe("+919800000099")
  })

  test("handles null values in patient data", () => {
    const original = makePatientRow({ medical_alerts: null })
    const current = makeCurrentSnapshot({ medical_alerts: "Penicillin" })
    const local = makeLocalValues({ medical_alerts: "Aspirin" })

    const { result } = renderHook(() =>
      useConflictResolution({ original, current, local }),
    )

    expect(result.current.hasConflicts).toBe(true)
    expect(result.current.conflicts).toHaveLength(1)
    expect(result.current.conflicts[0]).toMatchObject({
      field: "medical_alerts",
      label: "Medical Alerts",
      original: "",
      current: "Penicillin",
      local: "Aspirin",
    })
  })
})
