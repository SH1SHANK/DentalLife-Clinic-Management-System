import { supabase } from "@/infrastructure/supabase/client"
import { getTodayInKolkata } from "@/shared/lib/date"
import type { PatientSaveTreatment } from "@/features/patients"
import type { TreatmentDraft } from "../model/treatment-draft"
import type { TreatmentStatus } from "../model/treatment-types"

export type { TreatmentDraft } from "../model/treatment-draft"

export interface TreatmentRow {
  id: string
  patient_id: string
  visit_id: string | null
  treatment_type: string
  description: string | null
  status: string
  treatment_date: string | null
  estimated_date: string | null
  completed_at: string | null
  tooth_numbers: string[] | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface TreatmentSessionRow {
  id: string
  treatment_id: string
  visit_id: string
  patient_id: string
  session_notes: string | null
  performed_at: string
  created_by: string | null
  created_at: string
}

export interface TreatmentWritePayload {
  patient_id: string
  treatment_type: string
  description: string | null
  status: TreatmentStatus
  treatment_date: string
}

export interface TreatmentSessionInput {
  treatmentId: string
  visitId: string
  patientId: string
  sessionNotes?: string | null
  performedAt?: string
}

/**
 * Seam for treatment plans, sessions and status transitions. Legal transition
 * rules stay in the database trigger; the adapter surfaces its errors verbatim
 * instead of re-implementing the state machine in the client.
 */
export interface TreatmentsAdapter {
  insertTreatments: (rows: TreatmentWritePayload[]) => Promise<void>
  listTreatmentsForPatient: (patientId: string) => Promise<TreatmentRow[]>
  updateStatus: (treatmentId: string, status: TreatmentStatus) => Promise<void>
  listSessionsForTreatment: (
    treatmentId: string,
  ) => Promise<TreatmentSessionRow[]>
  insertSession: (input: TreatmentSessionInput) => Promise<TreatmentSessionRow>
}

const TREATMENT_COLUMNS =
  "id, patient_id, visit_id, treatment_type, description, status, treatment_date, estimated_date, completed_at, tooth_numbers, notes, created_at, updated_at"

export const supabaseTreatmentsAdapter: TreatmentsAdapter = {
  async insertTreatments(rows) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { error } = await supabase.from("treatments").insert(rows)
    if (error) throw new Error(error.message)
  },

  async listTreatmentsForPatient(patientId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("treatments")
      .select(TREATMENT_COLUMNS)
      .eq("patient_id", patientId)
      .order("treatment_date", { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []) as TreatmentRow[]
  },

  async updateStatus(treatmentId, status) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { error } = await supabase
      .from("treatments")
      .update({ status })
      .eq("id", treatmentId)
    if (error) throw new Error(error.message)
  },

  async listSessionsForTreatment(treatmentId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("treatment_sessions")
      .select(
        "id, treatment_id, visit_id, patient_id, session_notes, performed_at, created_by, created_at",
      )
      .eq("treatment_id", treatmentId)
      .order("performed_at", { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []) as TreatmentSessionRow[]
  },

  async insertSession(input) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("treatment_sessions")
      .insert({
        treatment_id: input.treatmentId,
        visit_id: input.visitId,
        patient_id: input.patientId,
        session_notes: input.sessionNotes ?? null,
        performed_at: input.performedAt,
      })
      .select(
        "id, treatment_id, visit_id, patient_id, session_notes, performed_at, created_by, created_at",
      )
      .single()
    if (error || !data) {
      throw new Error(error?.message ?? "Could not record treatment session.")
    }
    return data as TreatmentSessionRow
  },
}

export function buildTreatmentRows(
  patientId: string,
  draft: TreatmentDraft,
): TreatmentWritePayload[] {
  return draft.selected.map((treatment) => ({
    patient_id: patientId,
    treatment_type: treatment,
    description:
      treatment === "Other" ? draft.otherDescription.trim() || null : null,
    status: "completed",
    treatment_date: draft.date || getTodayInKolkata(),
  }))
}

/**
 * Shape the patient-save RPC consumes. Patient id is implicit in the RPC
 * call, so the rows omit it.
 */
export function toTreatmentSaveRows(
  draft: TreatmentDraft,
): PatientSaveTreatment[] {
  return draft.selected.map((treatment) => ({
    treatment_type: treatment,
    description:
      treatment === "Other" ? draft.otherDescription.trim() || null : null,
    status: "completed",
    treatment_date: draft.date || getTodayInKolkata(),
  }))
}

export async function recordTreatmentDraft(
  patientId: string,
  draft: TreatmentDraft,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<void> {
  if (draft.selected.length === 0) return
  await adapter.insertTreatments(buildTreatmentRows(patientId, draft))
}

export async function listPatientTreatments(
  patientId: string,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<TreatmentRow[]> {
  return adapter.listTreatmentsForPatient(patientId)
}

export async function updateTreatmentStatus(
  treatmentId: string,
  status: TreatmentStatus,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<void> {
  await adapter.updateStatus(treatmentId, status)
}

export async function listTreatmentSessions(
  treatmentId: string,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<TreatmentSessionRow[]> {
  return adapter.listSessionsForTreatment(treatmentId)
}

export async function recordTreatmentSession(
  input: TreatmentSessionInput,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<TreatmentSessionRow> {
  return adapter.insertSession(input)
}
