import { supabase } from "@/infrastructure/supabase/client"
import {
  isoToKolkataParts,
  kolkataDateTimeToIso,
} from "@/shared/lib/date"

export interface PatientRow {
  id: string
  op_number: string
  full_name: string
  age_years: number | null
  sex: string | null
  phone: string | null
  phone_secondary: string | null
  email: string | null
  address: string | null
  blood_group: string | null
  medical_alerts: string | null
  general_notes: string | null
  archived_at: string | null
  created_at: string
}

export interface OpConflict {
  id: string
  full_name: string
  archived: boolean
}

export interface PatientSaveInput {
  op_number: string
  full_name: string
  age_years: string
  sex?: string
  phone: string
  phone_secondary: string
  email: string
  address: string
  blood_group?: string
  medical_alerts: string
  general_notes: string
  registrationDate: string
}

export interface PatientWritePayload {
  created_at: string
  op_number: string
  full_name: string
  age_years: number | null
  sex: string | null
  phone: string
  phone_secondary: string | null
  email: string | null
  address: string | null
  blood_group: string | null
  medical_alerts: string | null
  general_notes: string | null
}

export type SavePatientResult =
  | { ok: false; opConflict: OpConflict }
  | { ok: true; patientId: string }

/**
 * Storage-independent seam for patient identity, demographics and lifecycle.
 * Adapters own the SQL; callers own validation and workflow composition.
 */
export interface PatientAdapter {
  fetchPatient: (patientId: string) => Promise<PatientRow | null>
  findOpConflict: (
    opNumber: string,
    excludePatientId?: string,
  ) => Promise<OpConflict | null>
  upsertPatient: (
    patientId: string | undefined,
    payload: PatientWritePayload,
  ) => Promise<string>
  setArchived: (patientId: string, archivedAtIso: string | null) => Promise<void>
}

const PATIENT_COLUMNS =
  "id, op_number, full_name, age_years, sex, phone, phone_secondary, email, address, blood_group, medical_alerts, general_notes, archived_at, created_at"

const UNIQUE_OP_VIOLATION =
  /duplicate key value violates unique constraint "patients_(lower_op_number_idx|op_number_key)"/

export const supabasePatientAdapter: PatientAdapter = {
  async fetchPatient(patientId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("patients")
      .select(PATIENT_COLUMNS)
      .eq("id", patientId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null
    return data as PatientRow
  },

  async findOpConflict(opNumber, excludePatientId) {
    if (!supabase) return null
    let query = supabase
      .from("patients")
      .select("id, full_name, archived_at")
      .ilike("op_number", opNumber)
      .limit(1)
    if (excludePatientId) {
      query = query.neq("id", excludePatientId)
    }
    const { data } = await query
    const match = (data ?? [])[0] as
      | { id: string; full_name: string; archived_at: string | null }
      | undefined
    if (!match) return null
    return {
      id: match.id,
      full_name: match.full_name,
      archived: Boolean(match.archived_at),
    }
  },

  async upsertPatient(patientId, payload) {
    if (!supabase) throw new Error("Database client is not configured.")
    if (!patientId) {
      const { data, error } = await supabase
        .from("patients")
        .insert(payload)
        .select("id")
        .single()
      if (error || !data) {
        throw new Error(
          error?.message ??
            "Could not save. Check your internet connection and try again.",
        )
      }
      return data.id as string
    }
    const { error } = await supabase
      .from("patients")
      .update(payload)
      .eq("id", patientId)
    if (error) throw new Error(error.message)
    return patientId
  },

  async setArchived(patientId, archivedAtIso) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { error } = await supabase
      .from("patients")
      .update({ archived_at: archivedAtIso })
      .eq("id", patientId)
    if (error) throw new Error(error.message)
  },
}

export function toPatientWritePayload(
  input: PatientSaveInput,
): PatientWritePayload {
  return {
    created_at: kolkataDateTimeToIso(input.registrationDate, "00:00"),
    op_number: input.op_number.trim(),
    full_name: input.full_name.trim(),
    age_years:
      input.age_years.trim() === "" ? null : Number(input.age_years),
    sex: input.sex || null,
    phone: input.phone,
    phone_secondary: input.phone_secondary || null,
    email: input.email.trim() || null,
    address: input.address.trim() || null,
    blood_group: input.blood_group || null,
    medical_alerts: input.medical_alerts.trim() || null,
    general_notes: input.general_notes.trim() || null,
  }
}

export async function loadPatient(
  patientId: string,
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<{ patient: PatientRow; registrationDate: string }> {
  const patient = await adapter.fetchPatient(patientId)
  if (!patient) throw new Error("Patient not found.")
  return {
    patient,
    registrationDate: isoToKolkataParts(patient.created_at).date,
  }
}

export async function checkOpAvailability(
  opNumber: string,
  excludePatientId?: string,
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<OpConflict | null> {
  const trimmed = opNumber.trim()
  if (!trimmed) return null
  return adapter.findOpConflict(trimmed, excludePatientId)
}

export async function savePatient(
  params: {
    patientId?: string
    isNew: boolean
    input: PatientSaveInput
  },
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<SavePatientResult> {
  const conflict = await checkOpAvailability(
    params.input.op_number,
    params.patientId,
    adapter,
  )
  if (conflict) return { ok: false, opConflict: conflict }

  if (!params.isNew && !params.patientId) {
    throw new Error("Missing patient id.")
  }

  const payload = toPatientWritePayload(params.input)
  try {
    const patientId = await adapter.upsertPatient(
      params.isNew ? undefined : params.patientId,
      payload,
    )
    return { ok: true, patientId }
  } catch (err) {
    // The unique index is the authority: a concurrent save can win the race
    // between the pre-check and the write. Re-resolve it into a field conflict.
    const message = err instanceof Error ? err.message : ""
    if (UNIQUE_OP_VIOLATION.test(message)) {
      const raced = await adapter.findOpConflict(
        payload.op_number,
        params.patientId,
      )
      if (raced) return { ok: false, opConflict: raced }
    }
    throw err
  }
}

export async function archivePatient(
  patientId: string,
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<void> {
  await adapter.setArchived(patientId, new Date().toISOString())
}

export async function restorePatient(
  patientId: string,
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<void> {
  await adapter.setArchived(patientId, null)
}
