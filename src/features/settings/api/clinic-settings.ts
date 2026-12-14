import { supabase } from "../../../infrastructure/supabase/client.ts"
import {
  OPD_END_HOUR,
  OPD_START_HOUR,
  SLOT_GRANULARITY_MINUTES,
  parseTimeToMinutes,
} from "../../../shared/lib/date.ts"

/**
 * Database-backed clinic settings (singleton row, migration
 * 20261214121353). Allowed fields are deliberately narrow: clinic
 * identity/contact, opening/closing hours, working days (ISO 1=Mon..7=Sun),
 * scheduling interval, and whether out-of-hours booking is permitted.
 * Timezone, OP-number rules and integration credentials are deployment
 * configuration and never editable here. Reads are available to all active
 * staff (RLS); writes go through the admin-gated update_clinic_settings RPC,
 * which validates server-side and audit-logs previous/current values.
 */
export interface ClinicSettings {
  clinicName: string
  email: string | null
  phone: string | null
  /** "HH:mm" clinic-local time. */
  openingTime: string
  closingTime: string
  openingMinutes: number
  closingMinutes: number
  /** ISO weekday numbers, 1=Monday .. 7=Sunday. */
  workingDays: number[]
  slotIntervalMinutes: number
  allowOutOfHours: boolean
  updatedAt: string | null
}

export const DEFAULT_CLINIC_SETTINGS: ClinicSettings = {
  clinicName: "DentalLife",
  email: null,
  phone: null,
  openingTime: "09:00",
  closingTime: "20:00",
  openingMinutes: OPD_START_HOUR * 60,
  closingMinutes: OPD_END_HOUR * 60,
  workingDays: [1, 2, 3, 4, 5, 6],
  slotIntervalMinutes: SLOT_GRANULARITY_MINUTES,
  allowOutOfHours: false,
  updatedAt: null,
}

interface ClinicSettingsRow {
  clinic_name: string
  email: string | null
  phone: string | null
  opening_time: string
  closing_time: string
  working_days: number[]
  slot_interval_minutes: number
  allow_out_of_hours: boolean
  updated_at: string | null
}

function normalize(row: ClinicSettingsRow): ClinicSettings {
  const openingTime = row.opening_time.slice(0, 5)
  const closingTime = row.closing_time.slice(0, 5)
  return {
    clinicName: row.clinic_name,
    email: row.email,
    phone: row.phone,
    openingTime,
    closingTime,
    openingMinutes: parseTimeToMinutes(openingTime),
    closingMinutes: parseTimeToMinutes(closingTime),
    workingDays: [...row.working_days].sort((a, b) => a - b),
    slotIntervalMinutes: row.slot_interval_minutes,
    allowOutOfHours: row.allow_out_of_hours,
    updatedAt: row.updated_at,
  }
}

export async function loadClinicSettings(): Promise<ClinicSettings> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("clinic_settings")
    .select(
      "clinic_name, email, phone, opening_time, closing_time, working_days, slot_interval_minutes, allow_out_of_hours, updated_at",
    )
    .eq("id", true)
    .single()
  if (error) throw new Error(error.message)
  return normalize(data as ClinicSettingsRow)
}

export interface ClinicSettingsInput {
  clinicName: string
  email: string | null
  phone: string | null
  openingTime: string
  closingTime: string
  workingDays: number[]
  slotIntervalMinutes: number
  allowOutOfHours: boolean
}

/** Administrator-only update via RPC (server-validated and audit-logged). */
export async function updateClinicSettings(
  input: ClinicSettingsInput,
): Promise<ClinicSettings> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase.rpc("update_clinic_settings", {
    p_clinic_name: input.clinicName,
    // Generated RPC args are non-null strings; the RPC treats "" as null.
    p_email: input.email ?? "",
    p_phone: input.phone ?? "",
    p_opening_time: input.openingTime,
    p_closing_time: input.closingTime,
    p_working_days: input.workingDays,
    p_slot_interval_minutes: input.slotIntervalMinutes,
    p_allow_out_of_hours: input.allowOutOfHours,
  })
  if (error) throw new Error(error.message)
  return normalize(data as unknown as ClinicSettingsRow)
}
