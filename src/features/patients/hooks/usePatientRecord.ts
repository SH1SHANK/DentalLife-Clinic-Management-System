import * as React from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { isSupabaseConfigured } from "@/shared/config/env"
import { useAuth } from "@/features/auth"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import {
  loadPatientVisits,
  type VisitSummary,
} from "@/features/clinical-records"
import {
  loadPatientFiles,
  type SavedPatientFileRecord,
} from "@/features/patient-files"
import { visitsKeys, visitsPolicy } from "@/features/clinical-records"
import { patientFilesKeys, patientFilesPolicy } from "@/features/patient-files"
import { loadPatient, type PatientRow } from "../api/patients"
import { patientsKeys, patientRecordPolicy } from "../api/query-keys"
import { safeErrorMessage } from "@/shared/lib/errors"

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

/**
 * Loads the patient identity, visit summaries and file metadata for a record
 * (Phase 11.7: three TanStack queries under feature-owned keys).
 *
 * The query layer never writes form state, so a background refresh cannot
 * clobber edits in progress. `patchPatient`/`dropFile` update the cached
 * record in place after confirmed mutations, exactly as the previous
 * hand-rolled state did.
 */
export function usePatientRecord(options: {
  patientId?: string
  isNew: boolean
}) {
  const { patientId, isNew } = options
  const { state: authState } = useAuth()
  const queryClient = useQueryClient()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { clinicId: authState.access.clinicId, userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const enabled = !isNew && Boolean(patientId) && isSupabaseConfigured && authState.status === "ready"

  const patientQuery = useQuery({
    queryKey: patientsKeys.record(
      identity,
      patientId ?? "",
    ),
    queryFn: () => loadPatient(patientId as string),
    enabled,
    ...patientRecordPolicy,
  })
  const visitsQuery = useQuery({
    queryKey: visitsKeys.patient(identity, patientId ?? ""),
    queryFn: () => loadPatientVisits(patientId as string),
    enabled,
    ...visitsPolicy,
  })
  const filesQuery = useQuery({
    queryKey: patientFilesKeys.patient(identity, patientId ?? ""),
    queryFn: () => loadPatientFiles(patientId as string),
    enabled,
    ...patientFilesPolicy,
  })

  const state: PatientRecordState = React.useMemo(() => {
    if (isNew) return { status: "new" }
    if (!isSupabaseConfigured) {
      return { status: "error", message: "Database client is not configured." }
    }
    const failed =
      patientQuery.error ?? visitsQuery.error ?? filesQuery.error
    const ready =
      patientQuery.data && visitsQuery.data && filesQuery.data
    if (ready) {
      return {
        status: "ready",
        record: {
          patient: patientQuery.data.patient,
          registrationDate: patientQuery.data.registrationDate,
          visits: visitsQuery.data,
          files: filesQuery.data,
        },
      }
    }
    if (failed) {
      return {
        status: "error",
        // Raw backend text never reaches the form; classification keeps
        // not-found/conflict semantics with safe wording.
        message: safeErrorMessage(failed),
      }
    }
    return { status: "loading" }
  }, [isNew, patientQuery.data, patientQuery.error, visitsQuery.data, visitsQuery.error, filesQuery.data, filesQuery.error])

  const reload = React.useCallback(async () => {
    if (!enabled || !patientId) return
    await Promise.all([
      patientQuery.refetch(),
      visitsQuery.refetch(),
      filesQuery.refetch(),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, patientId])

  /** Refreshes only the file list, leaving form values untouched. */
  const refreshFiles = React.useCallback(async () => {
    if (!patientId) return
    try {
      await filesQuery.refetch()
    } catch {
      // A background refresh failure leaves the last known list in place.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId])

  const dropFile = React.useCallback(
    (fileId: string) => {
      queryClient.setQueryData<SavedPatientFileRecord[]>(
        patientFilesKeys.patient(identity, patientId ?? ""),
        (previous) => previous?.filter((file) => file.id !== fileId),
      )
    },
    [identity, patientId, queryClient],
  )

  const patchPatient = React.useCallback(
    (patch: Partial<PatientRow>) => {
      queryClient.setQueryData<{ patient: PatientRow; registrationDate: string }>(
        patientsKeys.record(identity, patientId ?? ""),
        (previous) =>
          previous
            ? { ...previous, patient: { ...previous.patient, ...patch } }
            : previous,
      )
    },
    [identity, patientId, queryClient],
  )

  return { state, reload, refreshFiles, dropFile, patchPatient }
}
