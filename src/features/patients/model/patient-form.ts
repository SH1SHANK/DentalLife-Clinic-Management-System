import { isValidPhoneNumber } from "libphonenumber-js/min"
import { z } from "zod"
import { isValidEmail } from "@/shared/lib/email"
import { getTodayInKolkata, isValidDateKey } from "@/shared/lib/date"

export const patientSchema = z.object({
  // OP number is a free-form reference (any short unique string, e.g. a
  // simple sequence) — deliberately no format pattern beyond DB limits.
  op_number: z.string().trim().min(1, "Enter the OP number.").max(40),
  full_name: z.string().trim().min(1, "Enter patient name.").max(120),
  date_of_birth: z.string().refine(
    (v) => !v || (isValidDateKey(v) && v >= "1900-01-01" && v <= getTodayInKolkata()),
    "Enter a valid date of birth, no later than today.",
  ),
  sex: z.string().optional(),
  phone: z
    .string()
    .min(1, "Enter a phone number.")
    .refine(
      (value) => isValidPhoneNumber(value),
      "Check the country code and phone number.",
    ),
  phone_secondary: z
    .string()
    .refine(
      (v) => v === "" || isValidPhoneNumber(v),
      "Check the country code and phone number.",
    ),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidEmail(v), "Enter a valid email address."),
  address: z.string().optional(),
  blood_group: z.string().optional(),
  medical_alerts: z.string().optional(),
  general_notes: z.string().optional(),
})

export type PatientFormValues = z.infer<typeof patientSchema>

export const PATIENT_FORM_DEFAULTS: PatientFormValues = {
  op_number: "",
  full_name: "",
  date_of_birth: "",
  sex: "",
  phone: "",
  phone_secondary: "",
  email: "",
  address: "",
  blood_group: "",
  medical_alerts: "",
  general_notes: "",
}

export const FIELD_DOM_ID: Record<keyof PatientFormValues, string> = {
  op_number: "op-number",
  full_name: "full-name",
  date_of_birth: "date-of-birth",
  sex: "sex-group",
  phone: "phone",
  phone_secondary: "phone-secondary",
  email: "email",
  address: "address",
  blood_group: "blood-group",
  medical_alerts: "medical-alerts",
  general_notes: "additional-notes",
}
