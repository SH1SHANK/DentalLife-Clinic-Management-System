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
  treatment_sessions?: TreatmentSessionRow[]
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

const TREATMENT_COLUMNS =
  "id, patient_id, visit_id, treatment_type, description, status, treatment_date, estimated_date, completed_at, tooth_numbers, notes, created_at, updated_at, treatment_sessions(id, treatment_id, visit_id, patient_id, session_notes, performed_at, created_by, created_at)"

/**
 * Treatment plans and sessions (read-only here): plans are created only
 * inside the save_patient_tx RPC, and session/status writes await a
 * dedicated RPC if a UI for them is ever built.
 */
export async function listPatientTreatments(patientId: string): Promise<TreatmentRow[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("treatments")
    .select(TREATMENT_COLUMNS)
    .eq("patient_id", patientId)
    .order("treatment_date", { ascending: false })
    .order("performed_at", { ascending: true, foreignTable: "treatment_sessions" })
  if (error) throw new Error(error.message)
  return (data ?? []) as TreatmentRow[]
}

export async function listTreatmentSessions(treatmentId: string): Promise<TreatmentSessionRow[]> {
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


