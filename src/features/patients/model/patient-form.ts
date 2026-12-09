import { isValidPhoneNumber } from "libphonenumber-js/min"
import { z } from "zod"
import { isValidEmail } from "@/shared/lib/email"

export const patientSchema = z.object({
  op_number: z.string().trim().min(1, "Enter OP number, e.g. 2026-0418."),
  full_name: z.string().trim().min(1, "Enter patient name."),
  age_years: z
    .string()
    .trim()
    .refine(
      (v) =>
        v === "" || (/^\d+$/.test(v) && Number(v) >= 0 && Number(v) <= 125),
      "Enter age between 0 and 125.",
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
  age_years: "",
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
  age_years: "age-years",
  sex: "sex-group",
  phone: "phone",
  phone_secondary: "phone-secondary",
  email: "email",
  address: "address",
  blood_group: "blood-group",
  medical_alerts: "medical-alerts",
  general_notes: "additional-notes",
}
