import { formatDateIN } from "@/shared/lib/date"
import type { PatientRow } from "../api/patients"

// ISO date-only keys use the clinic's calendar, never the device's timezone.
export function ageInYears(birthDate: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4))
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years
}

export function patientAgeLabel(
  patient: Pick<PatientRow, "date_of_birth" | "legacy_age_years" | "legacy_age_recorded_at">,
  today: string,
): string | null {
  if (patient.date_of_birth) return `${ageInYears(patient.date_of_birth, today)} yrs`
  if (patient.legacy_age_years == null) return null
  const recorded = patient.legacy_age_recorded_at
  return `${patient.legacy_age_years} yrs recorded${recorded ? ` ${formatDateIN(recorded)}` : ""}`
}

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
  "Unknown",
] as const

export type BloodGroup = (typeof BLOOD_GROUPS)[number]

export const SEX_OPTIONS = ["Male", "Female", "Other"] as const

export type PatientSex = (typeof SEX_OPTIONS)[number]
