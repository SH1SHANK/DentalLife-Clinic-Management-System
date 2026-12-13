import * as React from "react"
import { getPhoneForForm } from "@/shared/lib/phone"
import type { PatientConflictSnapshot, PatientRow } from "../api/patients"
import type { PatientFormValues } from "../model/patient-form"

export interface FieldConflict {
  field: keyof PatientFormValues
  label: string
  original: string
  current: string
  local: string
}

export interface ConflictResolution {
  conflicts: FieldConflict[]
  hasConflicts: boolean
  resolutions: Partial<Record<keyof PatientFormValues, string>>
  clearResolutions: () => void
  resolve: (field: keyof PatientFormValues, value: string) => void
  resolveAll: (strategy: "keep_local" | "keep_current") => void
  getResolvedValues: () => PatientFormValues
}

const FIELD_LABELS: Record<keyof PatientFormValues, string> = {
  op_number: "OP Number",
  full_name: "Patient Name",
  date_of_birth: "Date of birth",
  sex: "Sex",
  phone: "Phone",
  phone_secondary: "Secondary Phone",
  email: "Email",
  address: "Address",
  blood_group: "Blood Group",
  medical_alerts: "Medical Alerts",
  general_notes: "General Notes",
}

export function patientRowToFormValues(
  patient: PatientConflictSnapshot,
): PatientFormValues {
  return {
    op_number: patient.op_number ?? "",
    full_name: patient.full_name ?? "",
    date_of_birth: patient.date_of_birth ?? "",
    sex: patient.sex ?? "",
    phone: getPhoneForForm(patient.phone),
    phone_secondary: getPhoneForForm(patient.phone_secondary),
    email: patient.email ?? "",
    address: patient.address ?? "",
    blood_group: patient.blood_group ?? "",
    medical_alerts: patient.medical_alerts ?? "",
    general_notes: patient.general_notes ?? "",
  }
}

/**
 * Three-way conflict resolution for patient form edits.
 *
 * Compares the original record (loaded when form opened), current database
 * record (after another user saved), and local edits (user's unsaved changes).
 * For each field:
 * - If only database changed: use database value
 * - If only user changed: keep user's value
 * - If both changed: mark as conflicting, require explicit resolution
 */
export function useConflictResolution(options: {
  original: PatientRow | PatientConflictSnapshot | null
  current: PatientConflictSnapshot | null
  local: PatientFormValues
}): ConflictResolution {
  const { original, current, local } = options
  const [resolutions, setResolutions] = React.useState<
    Partial<Record<keyof PatientFormValues, string>>
  >({})

  const clearResolutions = React.useCallback(() => setResolutions({}), [])

  const { conflicts, merged } = React.useMemo(() => {
    const result: FieldConflict[] = []
    if (!original || !current) return { conflicts: result, merged: local }
    const merged = { ...local }

    const originalValues = patientRowToFormValues(original)
    const currentValues = patientRowToFormValues(current)

    const fields = Object.keys(FIELD_LABELS) as Array<keyof PatientFormValues>

    for (const field of fields) {
      const originalValue = originalValues[field] ?? ""
      const currentValue = currentValues[field] ?? ""
      const localValue = local[field] ?? ""

      const databaseChanged = originalValue !== currentValue
      const userChanged = originalValue !== localValue

      if (databaseChanged && !userChanged) {
        merged[field] = currentValue
      } else if (databaseChanged && userChanged && currentValue !== localValue) {
        result.push({
          field,
          label: FIELD_LABELS[field],
          original: originalValue,
          current: currentValue,
          local: localValue,
        })
      }
    }

    return { conflicts: result, merged }
  }, [original, current, local])

  const resolve = React.useCallback(
    (field: keyof PatientFormValues, value: string) => {
      setResolutions((prev) => ({ ...prev, [field]: value }))
    },
    [],
  )

  const resolveAll = React.useCallback(
    (strategy: "keep_local" | "keep_current") => {
      const newResolutions: Partial<Record<keyof PatientFormValues, string>> = {}
      for (const conflict of conflicts) {
        newResolutions[conflict.field] =
          strategy === "keep_local" ? conflict.local : conflict.current
      }
      setResolutions(newResolutions)
    },
    [conflicts],
  )

  const getResolvedValues = React.useCallback(
    (): PatientFormValues => ({ ...merged, ...resolutions }),
    [merged, resolutions],
  )

  return {
    conflicts,
    hasConflicts: conflicts.length > 0,
    resolutions,
    clearResolutions,
    resolve,
    resolveAll,
    getResolvedValues,
  }
}
