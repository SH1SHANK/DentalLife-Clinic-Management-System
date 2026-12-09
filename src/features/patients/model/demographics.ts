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
