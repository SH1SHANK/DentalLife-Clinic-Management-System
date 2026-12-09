import * as React from "react"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  loadPatientVisits,
  type VisitSummary,
} from "@/features/clinical-records"
import {
  loadPatientFiles,
  type SavedPatientFileRecord,
} from "@/features/patient-files"
import { loadPatient, type PatientRow } from "../api/patients"

export interface LoadedPatientRecord {
  patient: PatientRow
  registrationDate: string
  visits: VisitSummary[]
  files: SavedPatientFileRecord[]
}

export type PatientRecordState =
  | { status: "new" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; record: LoadedPatientRecord }

function initialState(isNew: boolean): PatientRecordState {
  if (isNew) return { status: "new" }
  if (!isSupabaseConfigured) {
    return { status: "error", message: "Database client is not configured." }
  }
  return { status: "loading" }
}

/**
 * Loads the patient identity, visit summaries and file metadata for a record.
 * Owns loading/error state; never writes form state, so a background refresh
 * cannot clobber edits in progress.
 */
export function usePatientRecord(options: {
  patientId?: string
  isNew: boolean
}) {
  const { patientId, isNew } = options
  const [state, setState] = React.useState<PatientRecordState>(() =>
    initialState(isNew),
  )
  const requestRef = React.useRef(0)

  const fetchRecord = React.useCallback(
    async (id: string): Promise<LoadedPatientRecord> => {
      const [patientResult, visits, files] = await Promise.all([
        loadPatient(id),
        loadPatientVisits(id),
        loadPatientFiles(id),
      ])
      return {
        patient: patientResult.patient,
        registrationDate: patientResult.registrationDate,
        visits,
        files,
      }
    },
    [],
  )

  // Fetch without a synchronous loading transition: safe to call from an
  // effect and from an explicit retry alike.
  const fetchIntoState = React.useCallback(async () => {
    if (isNew || !patientId || !isSupabaseConfigured) return
    const requestId = ++requestRef.current
    try {
      const record = await fetchRecord(patientId)
      if (requestId !== requestRef.current) return
      setState({ status: "ready", record })
    } catch (err) {
      if (requestId !== requestRef.current) return
      setState({
        status: "error",
        message:
          err instanceof Error ? err.message : "Unable to load patient record.",
      })
    }
  }, [fetchRecord, isNew, patientId])

  const reload = React.useCallback(async () => {
    if (isNew || !patientId) return
    if (!isSupabaseConfigured) {
      setState({
        status: "error",
        message: "Database client is not configured.",
      })
      return
    }
    setState({ status: "loading" })
    await fetchIntoState()
  }, [fetchIntoState, isNew, patientId])

  /** Refreshes only the file list, leaving form values untouched. */
  const refreshFiles = React.useCallback(async () => {
    if (!patientId) return
    const generation = requestRef.current
    try {
      const files = await loadPatientFiles(patientId)
      if (generation !== requestRef.current) return
      setState((prev) =>
        prev.status === "ready"
          ? { status: "ready", record: { ...prev.record, files } }
          : prev,
      )
    } catch {
      // A background refresh failure leaves the last known list in place.
    }
  }, [patientId])

  const dropFile = React.useCallback((fileId: string) => {
    setState((prev) =>
      prev.status === "ready"
        ? {
            status: "ready",
            record: {
              ...prev.record,
              files: prev.record.files.filter((file) => file.id !== fileId),
            },
          }
        : prev,
    )
  }, [])

  const patchPatient = React.useCallback((patch: Partial<PatientRow>) => {
    setState((prev) =>
      prev.status === "ready"
        ? {
            status: "ready",
            record: {
              ...prev.record,
              patient: { ...prev.record.patient, ...patch },
            },
          }
        : prev,
    )
  }, [])

  React.useEffect(() => {
    if (isNew || !patientId || !isSupabaseConfigured) return
    const requestId = ++requestRef.current
    let active = true
    void fetchRecord(patientId).then(
      (record) => {
        if (!active || requestId !== requestRef.current) return
        setState({ status: "ready", record })
      },
      (err: unknown) => {
        if (!active || requestId !== requestRef.current) return
        setState({
          status: "error",
          message:
            err instanceof Error
              ? err.message
              : "Unable to load patient record.",
        })
      },
    )
    return () => {
      active = false
    }
  }, [fetchRecord, isNew, patientId])

  return { state, reload, refreshFiles, dropFile, patchPatient }
}
