import { supabase } from "@/infrastructure/supabase/client"
import { getTodayInKolkata } from "@/shared/lib/date"
import type { PatientSaveTreatment } from "@/features/patients"
import type { TreatmentDraft } from "../model/treatment-draft"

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

/**
 * Read seam for treatment plans and sessions (Phase 13.6.2). Direct client
 * writes were removed with the hardening migration: treatments are created
 * only inside the save_patient_tx RPC, and recording sessions/status
 * transitions requires an RPC if a UI for it is ever built.
 */
export interface TreatmentsAdapter {
  listTreatmentsForPatient: (patientId: string) => Promise<TreatmentRow[]>
  listSessionsForTreatment: (
    treatmentId: string,
  ) => Promise<TreatmentSessionRow[]>
}

const TREATMENT_COLUMNS =
  "id, patient_id, visit_id, treatment_type, description, status, treatment_date, estimated_date, completed_at, tooth_numbers, notes, created_at, updated_at"

export const supabaseTreatmentsAdapter: TreatmentsAdapter = {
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

}

/**
 * Shape the patient-save RPC consumes. Patient id is implicit in the RPC
 * call, so the rows omit it.
 */
export function toTreatmentSaveRows(
  draft: TreatmentDraft,
): PatientSaveTreatment[] {
  const date = draft.date || getTodayInKolkata()
  return draft.selected.map((treatment) => ({
    treatment_type: treatment,
    description:
      treatment === "Other" ? draft.otherDescription.trim() || null : null,
    status: "completed",
    treatment_date: date,
  }))
}

export async function listPatientTreatments(
  patientId: string,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<TreatmentRow[]> {
  return adapter.listTreatmentsForPatient(patientId)
}

export async function listTreatmentSessions(
  treatmentId: string,
  adapter: TreatmentsAdapter = supabaseTreatmentsAdapter,
): Promise<TreatmentSessionRow[]> {
  return adapter.listSessionsForTreatment(treatmentId)
}

