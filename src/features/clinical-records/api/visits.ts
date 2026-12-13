import { supabase } from "@/infrastructure/supabase/client"

export interface VisitSummary {
  id: string
  visited_at: string
}

export interface VisitRecord {
  id: string
  patient_id: string
  appointment_id: string | null
  visited_at: string
  chief_complaint: string | null
  clinical_findings: string | null
  diagnosis: string | null
  clinical_notes: string | null
  procedures_performed: string | null
  consent_details: string | null
  finalized_at: string | null
  amended_at: string | null
  amended_by: string | null
  amendment_reason: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface VisitAmendment {
  visitId: string
  reason: string
  chiefComplaint?: string | null
  clinicalFindings?: string | null
  diagnosis?: string | null
  clinicalNotes?: string | null
  proceduresPerformed?: string | null
  consentDetails?: string | null
}

export interface VisitCompletion {
  appointmentId: string
  visitedAt?: string
  chiefComplaint?: string | null
  clinicalFindings?: string | null
  diagnosis?: string | null
  clinicalNotes?: string | null
  proceduresPerformed?: string | null
  consentDetails?: string | null
  finalize?: boolean
}

export interface VisitRevision {
  id: string
  visit_id: string
  patient_id: string
  revision_number: number
  previous_data: Record<string, string | null>
  amendment_reason: string
  amended_by: string | null
  amended_at: string
}

/**
 * Seam for visits, finalized records and the append-only amendment history.
 * Completion and amendment stay behind the transactional RPCs; adapters never
 * write the visit tables directly.
 */
export interface ClinicalRecordAdapter {
  listVisitsForPatient: (patientId: string) => Promise<VisitSummary[]>
  amendVisit: (input: VisitAmendment) => Promise<VisitRecord>
  completeAppointmentWithVisit: (input: VisitCompletion) => Promise<VisitRecord>
  listVisitRevisions: (visitId: string) => Promise<VisitRevision[]>
}

export const supabaseClinicalRecordAdapter: ClinicalRecordAdapter = {
  async listVisitsForPatient(patientId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("visits")
      .select("id, visited_at")
      .eq("patient_id", patientId)
      .order("visited_at", { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []) as VisitSummary[]
  },

  async amendVisit(input) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("amend_visit", {
      p_visit_id: input.visitId,
      p_reason: input.reason,
      p_chief_complaint: input.chiefComplaint ?? undefined,
      p_clinical_findings: input.clinicalFindings ?? undefined,
      p_diagnosis: input.diagnosis ?? undefined,
      p_clinical_notes: input.clinicalNotes ?? undefined,
      p_procedures_performed: input.proceduresPerformed ?? undefined,
      p_consent_details: input.consentDetails ?? undefined,
    })
    if (error || !data) {
      throw new Error(error?.message ?? "Could not amend visit.")
    }
    return data as VisitRecord
  },

  async completeAppointmentWithVisit(input) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase.rpc("complete_appointment_with_visit", {
      p_appointment_id: input.appointmentId,
      p_visited_at: input.visitedAt,
      p_chief_complaint: input.chiefComplaint ?? undefined,
      p_clinical_findings: input.clinicalFindings ?? undefined,
      p_diagnosis: input.diagnosis ?? undefined,
      p_clinical_notes: input.clinicalNotes ?? undefined,
      p_procedures_performed: input.proceduresPerformed ?? undefined,
      p_consent_details: input.consentDetails ?? undefined,
      p_finalize: input.finalize ?? true,
    })
    if (error || !data) {
      throw new Error(error?.message ?? "Could not complete appointment.")
    }
    return data as VisitRecord
  },

  async listVisitRevisions(visitId) {
    if (!supabase) throw new Error("Database client is not configured.")
    const { data, error } = await supabase
      .from("visit_amendments")
      .select("id, visit_id, patient_id, revision_number, previous_data, amendment_reason, amended_by, amended_at")
      .eq("visit_id", visitId)
      .order("revision_number")
    if (error) throw error
    return data as VisitRevision[]
  },
}

export async function loadPatientVisits(
  patientId: string,
  adapter: ClinicalRecordAdapter = supabaseClinicalRecordAdapter,
): Promise<VisitSummary[]> {
  return adapter.listVisitsForPatient(patientId)
}

export async function amendVisit(
  input: VisitAmendment,
  adapter: ClinicalRecordAdapter = supabaseClinicalRecordAdapter,
): Promise<VisitRecord> {
  if (input.reason.trim().length < 3) {
    throw new Error("An amendment reason (at least 3 characters) is required.")
  }
  return adapter.amendVisit({ ...input, reason: input.reason.trim() })
}

export async function completeAppointmentWithVisit(
  input: VisitCompletion,
  adapter: ClinicalRecordAdapter = supabaseClinicalRecordAdapter,
): Promise<VisitRecord> {
  return adapter.completeAppointmentWithVisit(input)
}

export async function loadVisitRevisions(
  visitId: string,
  adapter: ClinicalRecordAdapter = supabaseClinicalRecordAdapter,
): Promise<VisitRevision[]> {
  return adapter.listVisitRevisions(visitId)
}

const VISIT_RECORD_COLUMNS =
  "id, patient_id, appointment_id, visited_at, chief_complaint, clinical_findings, diagnosis, clinical_notes, procedures_performed, consent_details, finalized_at, amended_at, amended_by, amendment_reason, created_by, created_at, updated_at"

/** Full visit records for the patient record history view (Phase 12.3). */
export interface CreateVisitInput {
  patientId: string
  appointmentId?: string | null
  visitedAt?: string
  chiefComplaint?: string | null
  clinicalFindings?: string | null
  diagnosis?: string | null
  clinicalNotes?: string | null
  proceduresPerformed?: string | null
  consentDetails?: string | null
  finalize?: boolean
}

/**
 * Records a visit without completing a scheduled appointment through the
 * completion RPC: walk-ins (no appointment) and documentation for an
 * already-completed appointment. Scheduled appointments passed here are
 * completed in the same transaction by the RPC.
 */
export async function createVisitRecord(input: CreateVisitInput): Promise<VisitRecord> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase.rpc("create_visit", {
    p_patient_id: input.patientId,
    p_appointment_id: input.appointmentId ?? null,
    p_visited_at: input.visitedAt ?? undefined,
    p_chief_complaint: input.chiefComplaint ?? null,
    p_clinical_findings: input.clinicalFindings ?? null,
    p_diagnosis: input.diagnosis ?? null,
    p_clinical_notes: input.clinicalNotes ?? null,
    p_procedures_performed: input.proceduresPerformed ?? null,
    p_consent_details: input.consentDetails ?? null,
    p_finalize: input.finalize ?? true,
  })
  if (error || !data) {
    throw new Error(error?.message ?? "Could not save the visit.")
  }
  return data as VisitRecord
}

/**
 * Appointment IDs (bounded set passed in by caller) that already have a
 * linked visit. Used to distinguish "View visit" from "Record visit" for
 * completed appointments without an N+1 query.
 */
export async function loadVisitAppointmentIds(
  appointmentIds: string[],
): Promise<string[]> {
  if (!supabase || appointmentIds.length === 0) return []
  const { data, error } = await supabase
    .from("visits")
    .select("appointment_id")
    .in("appointment_id", appointmentIds)
  if (error) throw new Error(error.message)
  return [...new Set((data ?? []).map((r) => r.appointment_id as string).filter(Boolean))]
}

export async function loadPatientVisitRecords(
  patientId: string,
): Promise<VisitRecord[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("visits")
    .select(VISIT_RECORD_COLUMNS)
    .eq("patient_id", patientId)
    .order("visited_at", { ascending: false })
  if (error) throw error
  return (data ?? []) as VisitRecord[]
}

/** All amendment snapshots for a patient, newest revision first. */
export async function loadPatientAmendments(
  patientId: string,
): Promise<VisitRevision[]> {
  if (!supabase) throw new Error("Database client is not configured.")
  const { data, error } = await supabase
    .from("visit_amendments")
    .select("id, visit_id, patient_id, revision_number, previous_data, amendment_reason, amended_by, amended_at")
    .eq("patient_id", patientId)
    .order("revision_number", { ascending: false })
  if (error) throw error
  return data as VisitRevision[]
}

