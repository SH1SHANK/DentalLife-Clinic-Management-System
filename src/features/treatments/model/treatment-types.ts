export const TREATMENT_TYPES = [
  "RCT",
  "Crown",
  "Implants",
  "Fillings",
  "Scaling",
  "Extraction",
  "RPD",
  "FPD",
  "Braces / Aligners",
  "Other",
] as const

export type TreatmentType = (typeof TREATMENT_TYPES)[number]

export const TREATMENT_STATUSES = ["planned", "in_progress", "completed"] as const

export type TreatmentStatus = (typeof TREATMENT_STATUSES)[number]
