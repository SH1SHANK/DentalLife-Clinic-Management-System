import { supabase } from "@/infrastructure/supabase/client"
import type { Json } from "@/infrastructure/supabase/database.types"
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
  revision: number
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

/** The shape `public.save_patient_tx` consumes as `p_input`. */
export interface PatientRpcInput {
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

export interface PatientSaveTreatment {
  treatment_type: string
  description: string | null
  status: "planned" | "in_progress" | "completed"
  treatment_date: string
}

export interface PatientConflictSnapshot {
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

export type PatientSaveOutcome =
  | { outcome: "ok"; patientId: string; revision: number; treatments: number }
  | {
      outcome: "conflict"
      currentRevision: number
      current: PatientConflictSnapshot
    }
  | { outcome: "op_conflict"; opConflict: OpConflict }
  | { outcome: "validation"; field: string; message: string }
  | { outcome: "forbidden"; message: string }
  | { outcome: "operation_conflict"; message: string }
  | { outcome: "not_found" }

export type PatientArchiveOutcome =
  | { outcome: "ok"; revision: number; archived: boolean }
  | { outcome: "conflict"; currentRevision: number }
  | { outcome: "validation"; field: string; message: string }
  | { outcome: "not_found" }

export interface PatientSaveRequest {
  operationId: string
  patientId?: string
  expectedRevision?: number
  input: PatientSaveInput
  treatments: PatientSaveTreatment[]
}

export interface PatientAdapter {
  fetchPatient: (patientId: string) => Promise<PatientRow | null>
  findOpConflict: (
    opNumber: string,
    excludePatientId?: string,
  ) => Promise<OpConflict | null>
  save: (
    request: PatientSaveRequest,
    rpcInput: PatientRpcInput,
  ) => Promise<Record<string, unknown>>
  setArchived: (
    patientId: string,
    expectedRevision: number,
    archived: boolean,
  ) => Promise<Record<string, unknown>>
}

const PATIENT_COLUMNS =
  "id, op_number, full_name, age_years, sex, phone, phone_secondary, email, address, blood_group, medical_alerts, general_notes, archived_at, created_at, revision"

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

  async save(request, rpcInput) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("save_patient_tx", {
      p_operation_id: request.operationId,
      p_input: rpcInput as unknown as Json,
      p_patient_id: (request.patientId ?? null) as unknown as string,
      p_expected_revision: (request.expectedRevision ?? null) as unknown as number,
      p_treatments: request.treatments as unknown as Json,
    })
    if (error) throw new Error(error.message)
    return (data ?? {}) as Record<string, unknown>
  },

  async setArchived(patientId, expectedRevision, archived) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("set_patient_archived_tx", {
      p_patient_id: patientId,
      p_expected_revision: expectedRevision,
      p_archived: archived,
    })
    if (error) throw new Error(error.message)
    return (data ?? {}) as Record<string, unknown>
  },
}

export function toPatientRpcInput(input: PatientSaveInput): PatientRpcInput {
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

/**
 * Stable digest of the logical save. The form mints a new operation id when
 * this changes (e.g. after a conflict resolution) and reuses the id while the
 * payload is unchanged, so a retry after a lost response is idempotent.
 */
export function patientSaveDigest(request: PatientSaveRequest): string {
  return JSON.stringify({
    operationIdScope: request.patientId ?? null,
    expectedRevision: request.expectedRevision ?? null,
    input: toPatientRpcInput(request.input),
    treatments: request.treatments,
  })
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0)
}

function mapConflictSnapshot(value: unknown): PatientConflictSnapshot {
  const raw = asRecord(value)
  return {
    op_number: asString(raw.op_number),
    full_name: asString(raw.full_name),
    age_years: raw.age_years === null ? null : asNumber(raw.age_years),
    sex: raw.sex === null ? null : asString(raw.sex),
    phone: raw.phone === null ? null : asString(raw.phone),
    phone_secondary:
      raw.phone_secondary === null ? null : asString(raw.phone_secondary),
    email: raw.email === null ? null : asString(raw.email),
    address: raw.address === null ? null : asString(raw.address),
    blood_group: raw.blood_group === null ? null : asString(raw.blood_group),
    medical_alerts:
      raw.medical_alerts === null ? null : asString(raw.medical_alerts),
    general_notes:
      raw.general_notes === null ? null : asString(raw.general_notes),
    archived_at: raw.archived_at === null ? null : asString(raw.archived_at),
    created_at: asString(raw.created_at),
  }
}

export function mapPatientSaveOutcome(
  raw: Record<string, unknown>,
): PatientSaveOutcome {
  switch (raw.outcome) {
    case "ok":
      return {
        outcome: "ok",
        patientId: asString(raw.patient_id),
        revision: asNumber(raw.revision),
        treatments: asNumber(raw.treatments),
      }
    case "conflict":
      return {
        outcome: "conflict",
        currentRevision: asNumber(raw.current_revision),
        current: mapConflictSnapshot(raw.current),
      }
    case "op_conflict": {
      const owner = asRecord(raw.op_owner)
      return {
        outcome: "op_conflict",
        opConflict: {
          id: asString(owner.id),
          full_name: asString(owner.full_name),
          archived: Boolean(owner.archived),
        },
      }
    }
    case "validation":
      return {
        outcome: "validation",
        field: asString(raw.field),
        message: asString(raw.message),
      }
    case "forbidden":
      return { outcome: "forbidden", message: asString(raw.message) }
    case "operation_conflict":
      return { outcome: "operation_conflict", message: asString(raw.message) }
    case "not_found":
      return { outcome: "not_found" }
    default:
      throw new Error("Unexpected patient save outcome.")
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
  request: PatientSaveRequest,
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<PatientSaveOutcome> {
  const raw = await adapter.save(request, toPatientRpcInput(request.input))
  return mapPatientSaveOutcome(raw)
}

export async function setPatientArchived(
  params: {
    patientId: string
    expectedRevision: number
    archived: boolean
  },
  adapter: PatientAdapter = supabasePatientAdapter,
): Promise<PatientArchiveOutcome> {
  const raw = await adapter.setArchived(
    params.patientId,
    params.expectedRevision,
    params.archived,
  )
  switch (raw.outcome) {
    case "ok":
      return {
        outcome: "ok",
        revision: asNumber(raw.revision),
        archived: Boolean(raw.archived),
      }
    case "conflict":
      return {
        outcome: "conflict",
        currentRevision: asNumber(raw.current_revision),
      }
    case "validation":
      return {
        outcome: "validation",
        field: asString(raw.field),
        message: asString(raw.message),
      }
    case "not_found":
      return { outcome: "not_found" }
    default:
      throw new Error("Unexpected archive outcome.")
  }
}

export interface RecentPatientRegistration {
  id: string
  full_name: string
  op_number: string
  created_at: string
}

export async function countActivePatients(): Promise<number> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { count, error } = await supabase
    .from("patients")
    .select("id", { count: "exact", head: true })
    .is("archived_at", null)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function countPatientsRegisteredSince(isoDate: string): Promise<number> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { count, error } = await supabase
    .from("patients")
    .select("id", { count: "exact", head: true })
    .is("archived_at", null)
    .gte("created_at", isoDate)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function listRecentPatientRegistrations(
  limit: number
): Promise<RecentPatientRegistration[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("patients")
    .select("id, full_name, op_number, created_at")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as RecentPatientRegistration[]
}

export { UNIQUE_OP_VIOLATION }
