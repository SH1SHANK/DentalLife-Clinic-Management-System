import * as React from "react"
import { AlertCircle } from "lucide-react"
import { useLocation, useNavigate, useParams } from "react-router"
import { useAuth } from "@/features/auth"
import {
  PhotosDocumentsSection,
  requestPatientFileDeletion,
  uploadPatientFileBatch,
  useStagedPatientFiles,
  type SavedPatientFile,
  type StagedPatientFile,
} from "@/features/patient-files"
import {
  toTreatmentSaveRows,
  TreatmentDoneSection,
  useTreatmentDraft,
} from "@/features/treatments"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  formatCurrentTime12hInKolkata,
  getTodayInKolkata,
} from "@/shared/lib/date"
import { getPhoneForForm } from "@/shared/lib/phone"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { ConfirmDialog, FormSection } from "@/shared/ui/composites"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { usePatientSearch, useShellHeader } from "@/shared/ui/shell"
import {
  patientSaveDigest,
  savePatient,
  setPatientArchived,
  toPatientRpcInput,
  type PatientSaveOutcome,
} from "../api/patients"
import { classifyNewPatientPrefill } from "../api/patient-search"
import { ConflictResolutionDialog } from "../components/ConflictResolutionDialog"
import {
  PatientFormAlerts,
  type FormErrorEntry,
} from "../components/PatientFormAlerts"
import { PatientClinicalSection } from "../components/PatientClinicalSection"
import { PatientContactSection } from "../components/PatientContactSection"
import { PatientFormFooter } from "../components/PatientFormFooter"
import { PatientHeaderActions } from "../components/PatientHeaderActions"
import { PatientIdentitySection } from "../components/PatientIdentitySection"
import { useKeyboardOffset } from "../hooks/useKeyboardOffset"
import { useNetworkStatus } from "../hooks/useNetworkStatus"
import { AppointmentDialog, appointmentsKeys } from "@/features/appointments"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { useQueryClient } from "@tanstack/react-query"
import { useConnectivityState } from "@/shared/lib/connectivity"
import {
  beginCriticalOperation,
  trackCriticalOperation,
} from "@/shared/lib/critical-operations"
import { classifyMutationError } from "@/shared/lib/mutation-safety"
import { usePatientForm } from "../hooks/usePatientForm"
import { usePatientRecord } from "../hooks/usePatientRecord"
import { FIELD_DOM_ID, type PatientFormValues } from "../model/patient-form"
import { patientAgeLabel } from "../model/demographics"

export function PatientFormPage() {
  const { id } = useParams<{ id: string }>()
  const isNew = !id
  const { can, canDeletePatientFile, state: authState } = useAuth()
  const queryClient = useQueryClient()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const [bookOpen, setBookOpen] = React.useState(false)
  const canEditOpNumber = isNew || can("patients.change_op_number")
  const navigate = useNavigate()
  const location = useLocation()

  const isOnline = useNetworkStatus()
  const connectivity = useConnectivityState()
  const uncertainEndRef = React.useRef<(() => void) | null>(null)
  const keyboardOffset = useKeyboardOffset()

  const record = usePatientRecord({ patientId: id, isNew })
  const { refreshFiles, dropFile, patchPatient } = record
  const treatment = useTreatmentDraft()
  const staged = useStagedPatientFiles()
  const { applyProgress } = staged

  const patientForm = usePatientForm({
    record: record.state,
    isNew,
    hasExternalUnsavedChanges: staged.hasPending || treatment.isActive,
  })
  const {
    form,
    initialized,
    registrationDate,
    setRegistrationDate,
    revision,
    setRevision,
    setPhoneCountry,
    setSecondaryPhoneCountry,
    opConflict,
    checkOpNumber,
    setOpConflict,
    watchedFullName,
    watchedSex,
    watchedBloodGroup,
    selectedPhoneCountry,
    selectedSecondaryPhoneCountry,
    hasUnsavedChanges,
    blocker,
    allowLeave,
    conflictOpen,
    conflictResolution,
    beginConflict,
    confirmConflict,
    cancelConflict,
    markSaved,
  } = patientForm

  const [saving, setSaving] = React.useState(false)
  const [lastSavedText, setLastSavedText] = React.useState<string | null>(null)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [archiveOpen, setArchiveOpen] = React.useState(false)
  const [restoreOpen, setRestoreOpen] = React.useState(false)
  const [cancelOpen, setCancelOpen] = React.useState(false)
  const errorSummaryRef = React.useRef<HTMLDivElement>(null)
  const submittingRef = React.useRef(false)
  const conflictRevisionRef = React.useRef<number | null>(null)
  const operationIdRef = React.useRef<string>(crypto.randomUUID())
  const operationDigestRef = React.useRef<string | null>(null)

  // Register unsaved work in the centralized critical-operation registry
  // (Phase 11.7) so a service-worker update can never reload mid-edit, in
  // this or any other open tab. In-memory only: unsaved edits do not
  // survive tab/browser termination.
  React.useEffect(() => {
    if (!hasUnsavedChanges) return
    return beginCriticalOperation("unsaved-form")
  }, [hasUnsavedChanges])

  // Prefill from the empty search state on /patients/new.
  React.useEffect(() => {
    if (!isNew) return
    const state = location.state as { prefillQuery?: string } | null
    const classified = classifyNewPatientPrefill(state?.prefillQuery ?? "")
    if (!classified) return
    form.setValue(
      classified.field,
      classified.field === "phone"
        ? getPhoneForForm(classified.value)
        : classified.value,
    )
  }, [isNew, location.state, form])

  const archived =
    record.state.status === "ready" &&
    Boolean(record.state.record.patient.archived_at)
  const openPatientSearch = usePatientSearch()

  const headerConfig = React.useMemo(
    () => ({
      title: isNew ? "New Patient" : watchedFullName || "Patient",
      breadcrumbs: [{ label: "Patients", href: "/patients" }],
      headerActions: (
        <PatientHeaderActions
          isNew={isNew}
          isArchived={archived}
          onFindPatient={() => openPatientSearch?.()}
          onBookAppointment={() => setBookOpen(true)}
          onArchive={() => setArchiveOpen(true)}
          onRestore={() => setRestoreOpen(true)}
        />
      ),
    }),
    [isNew, watchedFullName, archived, openPatientSearch],
  )
  useShellHeader(headerConfig)

  const onSubmit = async (values: PatientFormValues) => {
    if (!isSupabaseConfigured) return
    // A second submit (Enter plus click) must not write treatments or files twice.
    if (submittingRef.current) return
    if (
      !canEditOpNumber &&
      values.op_number !== form.formState.defaultValues?.op_number
    ) {
      notifyError("Only administrators can change a patient OP number.")
      return
    }
    setSaveError(null)

    if (connectivity === "offline") {
      const message =
        "You are offline — this change is not saved yet. Stay on this page and try again when you reconnect; your entries are preserved here."
      setSaveError(message)
      notifyError(message)
      return
    }

    submittingRef.current = true
    setSaving(true)
    const endSaveOperation = beginCriticalOperation("patient-save")
    try {
      const input = {
        ...values,
        address: values.address ?? "",
        medical_alerts: values.medical_alerts ?? "",
        general_notes: values.general_notes ?? "",
        registrationDate,
      }
      const treatments = toTreatmentSaveRows(treatment.draft)
      const digest = patientSaveDigest({
        operationId: operationIdRef.current,
        patientId: id,
        expectedRevision: conflictRevisionRef.current ?? revision ?? undefined,
        input,
        treatments,
      })
      if (digest !== operationDigestRef.current) {
        operationIdRef.current = crypto.randomUUID()
        operationDigestRef.current = digest
      }

      const outcome: PatientSaveOutcome = await savePatient({
        operationId: operationIdRef.current,
        patientId: id,
        expectedRevision: conflictRevisionRef.current ?? revision ?? undefined,
        input,
        treatments,
      })

      if (outcome.outcome === "conflict") {
        beginConflict(outcome.current, outcome.currentRevision)
        return
      }
      if (outcome.outcome === "op_conflict") {
        setOpConflict(outcome.opConflict)
        window.requestAnimationFrame(() => errorSummaryRef.current?.focus())
        return
      }
      if (outcome.outcome === "validation") {
        const message = outcome.message || "Could not save the patient record."
        setSaveError(message)
        notifyError(message)
        return
      }
      if (outcome.outcome === "forbidden") {
        const message =
          outcome.message || "You do not have permission to save this patient."
        setSaveError(message)
        notifyError(message)
        return
      }
      if (outcome.outcome === "operation_conflict") {
        const message =
          outcome.message || "A duplicate save is in progress. Try again."
        setSaveError(message)
        notifyError(message)
        return
      }
      if (outcome.outcome === "not_found") {
        const message = "Patient not found. It may have been deleted."
        setSaveError(message)
        notifyError(message)
        return
      }

      uncertainEndRef.current?.()
      uncertainEndRef.current = null
      const patientId = outcome.patientId
      setRevision(outcome.revision)
      // Keep the cached record's revision authoritative without a refetch:
      // the transaction's returned revision is sufficient (Phase 11.9 §5).
      patchPatient({ revision: outcome.revision })

      let uploadFailed = 0
      const stagedSnapshot = staged.files
      if (stagedSnapshot.length > 0) {
        const uploads = await trackCriticalOperation(
          "clinical-file-upload",
          () => uploadPatientFileBatch(patientId, stagedSnapshot, applyProgress, (localId) => staged.signalFor(localId)),
        )
        uploadFailed = uploads.failed
      }

      if (uploadFailed > 0) {
        allowLeave()
        notifyError(
          `Patient saved, but ${uploadFailed} ${uploadFailed === 1 ? "file" : "files"} could not upload. Click Try again below.`,
        )
        if (isNew) {
          navigate(`/patients/${patientId}?startVisit=1`, { replace: true })
        } else if (stagedSnapshot.length > uploadFailed) {
          await refreshFiles()
        }
        return
      }

      if (treatment.isActive) {
        treatment.reset()
      }

      setLastSavedText(`Saved ${formatCurrentTime12hInKolkata()}`)
      notifySuccess("Patient saved")
      form.reset(values)
      markSaved(toPatientRpcInput(input))

      if (isNew) {
        allowLeave()
        // Land in the clinical workspace with the consultation ready to
        // record, instead of a passive record view (Phase 13.8).
        navigate(`/patients/${patientId}?startVisit=1`, { replace: true })
      } else if (stagedSnapshot.length > 0) {
        await refreshFiles()
      }
    } catch (err) {
      if (classifyMutationError(err) === "uncertain") {
        // The save may have committed before the connection failed. Hold a
        // critical-operation registration until the outcome is reconciled
        // (record reload / next authoritative save) and tell the user plainly.
        uncertainEndRef.current?.()
        uncertainEndRef.current = beginCriticalOperation("uncertain-mutation")
        const message =
          "Connection lost during save — this change may or may not have been saved. Your entries are still here; reconnect, then reload the record to check before saving again."
        setSaveError(message)
        notifyError(message)
      } else {
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Could not save. Check your internet connection and try again."
        setSaveError(message)
        notifyError(message)
      }
    } finally {
      endSaveOperation()
      submittingRef.current = false
      setSaving(false)
    }
  }

  const onInvalidSubmit = () => {
    window.requestAnimationFrame(() => {
      errorSummaryRef.current?.focus()
    })
  }

  const handleConflictResolutionConfirm = async () => {
    // confirmConflict applies the resolved values to the form and closes
    // the dialog; its returned revision is the one the retry must use,
    // because the revision state update has not committed yet.
    const confirmed = confirmConflict()
    if (!confirmed) return
    conflictRevisionRef.current = confirmed.revision
    try {
      await onSubmit(form.getValues())
    } finally {
      conflictRevisionRef.current = null
    }
  }

  const handleConflictResolutionCancel = () => {
    cancelConflict()
  }

  const handleArchivePatient = async () => {
    if (!isSupabaseConfigured || !id || revision === null) return
    // Optimistic-with-rollback: archive is genuinely reversible (restore
    // RPC is revision-checked), so reflect it immediately and roll back on
    // any non-ok outcome. Success is only toasted after confirmation, with
    // an Undo that performs the real restore transaction.
    const previousArchivedAt =
      record.state.status === "ready" ? record.state.record.patient.archived_at : null
    patchPatient({ archived_at: new Date().toISOString() })
    const rollbackArchive = () => patchPatient({ archived_at: previousArchivedAt })
    try {
      const outcome = await trackCriticalOperation("patient-save", () =>
        setPatientArchived({
          patientId: id,
          expectedRevision: revision,
          archived: true,
        }),
      )
      if (outcome.outcome === "conflict") {
        rollbackArchive()
        notifyError(
          `Another user saved changes to this patient. Please reload the page and try again.`,
        )
        return
      }
      if (outcome.outcome === "not_found") {
        rollbackArchive()
        notifyError("Patient not found. It may have been deleted.")
        return
      }
      if (outcome.outcome === "validation") {
        rollbackArchive()
        notifyError(outcome.message || "Could not archive the patient.")
        return
      }
      allowLeave()
      setRevision(outcome.revision)
      setArchiveOpen(false)
      notifySuccess("Patient archived", {
        duration: 10_000,
        action: {
          label: "Undo",
          onClick: () => {
            void trackCriticalOperation("patient-save", () =>
              setPatientArchived({
                patientId: id,
                expectedRevision: outcome.revision,
                archived: false,
              }),
            ).then((restoreOutcome) => {
              if (restoreOutcome.outcome === "ok") {
                notifySuccess("Patient restored")
              } else {
                notifyError("Could not undo the archive. Open the patient to check.")
              }
            }).catch(() => notifyError("Could not undo the archive. Open the patient to check."))
          },
        },
      })
      navigate("/patients")
    } catch (err) {
      rollbackArchive()
      notifyError(
        err instanceof Error ? err.message : "Could not archive patient.",
      )
    }
  }

  const handleRestorePatient = async () => {
    if (!isSupabaseConfigured || !id || revision === null) return
    const previousArchivedAt =
      record.state.status === "ready" ? record.state.record.patient.archived_at : null
    patchPatient({ archived_at: null })
    const rollbackRestore = () => patchPatient({ archived_at: previousArchivedAt })
    try {
      const outcome = await trackCriticalOperation("patient-save", () =>
        setPatientArchived({
          patientId: id,
          expectedRevision: revision,
          archived: false,
        }),
      )
      if (outcome.outcome === "conflict") {
        rollbackRestore()
        notifyError(
          `Another user saved changes to this patient. Please reload the page and try again.`,
        )
        return
      }
      if (outcome.outcome === "not_found") {
        rollbackRestore()
        notifyError("Patient not found. It may have been deleted.")
        return
      }
      if (outcome.outcome === "validation") {
        rollbackRestore()
        notifyError(outcome.message || "Could not restore the patient.")
        return
      }
      setRevision(outcome.revision)
      patchPatient({ archived_at: null })
      notifySuccess("Patient restored")
    } catch (err) {
      rollbackRestore()
      notifyError(
        err instanceof Error ? err.message : "Could not restore patient.",
      )
    }
  }

  const deleteSavedPatientFile = React.useCallback(
    async (file: SavedPatientFile) => {
      if (!isSupabaseConfigured || !canDeletePatientFile(file)) return false
      const result = await trackCriticalOperation("clinical-file-upload", () =>
        requestPatientFileDeletion(file),
      )
      if (!result.ok) {
        notifyError(result.message)
        return false
      }
      dropFile(file.id)
      notifySuccess(result.status === "archived" ? "File archived." : "File deleted.")
      return true
    },
    [canDeletePatientFile, dropFile],
  )

  const uploadStagedBatch = React.useCallback(
    async (targetPatientId: string, items: StagedPatientFile[]) => {
      const result = await trackCriticalOperation("clinical-file-upload", () =>
        uploadPatientFileBatch(targetPatientId, items, applyProgress, (localId) => staged.signalFor(localId)),
      )
      if (result.succeeded > 0) await refreshFiles()
      return result
    },
    [applyProgress, refreshFiles],
  )

  if (
    record.state.status === "loading" ||
    (record.state.status === "ready" && !initialized)
  ) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  if (record.state.status === "error") {
    return (
      <div className="p-4">
        <Alert variant="destructive">
          <AlertCircle className="size-5" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-base">
            <span>{record.state.message}</span>
            <Button
              variant="secondary"
              className="h-11 min-h-[44px] px-4 text-base"
              onClick={record.reload}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  const visits =
    record.state.status === "ready" ? record.state.record.visits : []
  const savedFiles =
    record.state.status === "ready" ? record.state.record.files : []
  const ageLabel =
    record.state.status === "ready"
      ? patientAgeLabel(record.state.record.patient, getTodayInKolkata())
      : null

  const formErrors: FormErrorEntry[] = []
  const errorEntries = Object.entries(form.formState.errors) as [
    keyof PatientFormValues,
    { message?: string } | undefined,
  ][]
  for (const [key, error] of errorEntries) {
    if (error?.message) {
      formErrors.push({
        key,
        domId: FIELD_DOM_ID[key],
        message: error.message,
      })
    }
  }
  if (opConflict) {
    formErrors.push({
      key: "op_conflict",
      domId: "op-number",
      message: `OP number ${form.getValues("op_number").trim()} is already used by ${opConflict.full_name}${opConflict.archived ? " (archived)" : ""}.`,
    })
  }

  return (
    <div className="patient-form-scope flex flex-col">
      <PatientFormAlerts
        isOnline={isOnline}
        errors={formErrors}
        saveError={saveError}
        summaryRef={errorSummaryRef}
      />

      <form
        id="patient-record-form"
        autoComplete="off"
        onSubmit={(event) =>
          void form.handleSubmit(onSubmit, onInvalidSubmit)(event)
        }
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            e.target instanceof HTMLInputElement &&
            e.target.type !== "submit"
          ) {
            e.preventDefault()
          }
        }}
        noValidate
        className="flex flex-col"
      >
        {!isNew && record.state.status === "ready" && (
          <div className="border-b border-gray-200 bg-gray-50/70 px-4 py-4 sm:px-6">
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-base font-semibold text-gray-900">
                    {record.state.record.patient.full_name}
                  </h2>
                  <Badge variant="neutral" className="tabular-nums">
                    OP {record.state.record.patient.op_number}
                  </Badge>
                  {archived && <Badge variant="warning">Archived</Badge>}
                </div>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500">
                  {ageLabel && <span>{ageLabel}</span>}
                  {record.state.record.patient.sex && (
                    <span>{record.state.record.patient.sex}</span>
                  )}
                  {record.state.record.patient.blood_group && (
                    <span>Blood {record.state.record.patient.blood_group}</span>
                  )}
                  {record.state.record.patient.phone && (
                    <span className="tabular-nums">
                      {record.state.record.patient.phone}
                    </span>
                  )}
                </p>
              </div>
              {record.state.record.patient.medical_alerts && (
                <div className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900">
                  <AlertCircle className="size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span className="max-w-[44ch] truncate">
                    {record.state.record.patient.medical_alerts}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        <nav
          aria-label="Patient record sections"
          className="sticky top-0 z-20 border-b border-gray-200 bg-white px-4 sm:px-6"
        >
          <div className="flex w-full gap-5 overflow-x-auto">
            {(
              [
                ["pf-details", "Details"],
                ["pf-contact", "Contact"],
                ["pf-clinical", "Medical"],
                ["pf-treatments", "Treatments"],
                ["pf-files", "Files"],
              ] as const
            ).map(([sectionId, label]) => (
              <a
                key={sectionId}
                href={`#${sectionId}`}
                className="shrink-0 border-b-2 border-transparent py-3 text-sm font-medium text-gray-500 transition-colors hover:border-gray-300 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {label}
              </a>
            ))}
          </div>
        </nav>

        <div className="w-full space-y-4 px-4 py-4 sm:px-6 sm:py-6">
          <div className="rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-6">
            <PatientIdentitySection
              form={form}
              isNew={isNew}
              canEditOpNumber={canEditOpNumber}
              registrationDate={registrationDate}
              onRegistrationDateChange={setRegistrationDate}
              opConflict={opConflict}
              onCheckOpNumber={(value) => void checkOpNumber(value)}
              watchedSex={watchedSex}
            />
          </div>
          <div className="rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-6">
            <PatientContactSection
              form={form}
              selectedPhoneCountry={selectedPhoneCountry}
              selectedSecondaryPhoneCountry={selectedSecondaryPhoneCountry}
              onPhoneCountryChange={setPhoneCountry}
              onSecondaryPhoneCountryChange={setSecondaryPhoneCountry}
            />
          </div>
          <div className="rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-6">
            <PatientClinicalSection
              form={form}
              watchedBloodGroup={watchedBloodGroup}
            />
          </div>
          <div className="rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-6">
            <TreatmentDoneSection
              draft={treatment.draft}
              onDraftChange={treatment.setDraft}
            />
          </div>
          <div className="rounded-xl border border-border bg-white p-4 shadow-(--shadow-elev-1) sm:p-6">
            <FormSection
              id="pf-files"
              title="Photos & documents"
              description="Radiographs, intraoral photos, and consent forms."
              className="scroll-mt-24"
            >
              <PhotosDocumentsSection
                patientId={id}
                isNew={isNew}
                visits={visits}
                savedFiles={savedFiles}
                staged={staged}
                canDeleteSavedFile={canDeletePatientFile}
                onDeleteSavedFile={deleteSavedPatientFile}
                onUploadStagedFiles={uploadStagedBatch}
              />
            </FormSection>
          </div>
        </div>

        <PatientFormFooter
          saving={saving}
          dirty={hasUnsavedChanges}
          lastSavedText={lastSavedText}
          isNew={isNew}
          keyboardOffset={keyboardOffset}
          onCancel={() => {
            if (hasUnsavedChanges) {
              setCancelOpen(true)
              return
            }
            navigate("/patients")
          }}
        />
      </form>

      {/* Unsaved changes confirm on Cancel */}
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Leave without saving?"
        description="You have changes that are not saved. Leave without saving?"
        cancelLabel="Stay on page"
        confirmLabel="Leave"
        tone="danger"
        onConfirm={() => {
          allowLeave()
          setCancelOpen(false)
          navigate("/patients")
        }}
      />

      {/* Unsaved changes confirm on Route navigation */}
      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") {
            blocker.reset()
          }
        }}
        title="Leave without saving?"
        description="You have changes that are not saved. Leave without saving?"
        cancelLabel="Stay on page"
        confirmLabel="Leave"
        tone="danger"
        onConfirm={() => {
          if (blocker.state === "blocked") {
            blocker.proceed()
          }
        }}
      />

      {/* Archive patient confirm */}
      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="Archive patient?"
        description={`This hides ${form.getValues("full_name")} from active search. OP No remains reserved.`}
        cancelLabel="Keep patient"
        confirmLabel="Archive patient"
        tone="danger"
        onConfirm={handleArchivePatient}
      />

      {/* Restore patient confirm */}
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Restore patient?"
        description={`This returns ${form.getValues("full_name")} to active search.`}
        cancelLabel="Keep archived"
        confirmLabel="Restore patient"
        tone="danger"
        onConfirm={handleRestorePatient}
      />

      {/* Conflict resolution dialog */}
      <ConflictResolutionDialog
        open={conflictOpen}
        conflicts={conflictResolution.conflicts}
        resolutions={conflictResolution.resolutions}
        onResolve={conflictResolution.resolve}
        onResolveAll={conflictResolution.resolveAll}
        onConfirm={handleConflictResolutionConfirm}
        onCancel={handleConflictResolutionCancel}
      />
      {/* Book appointment for this patient (Phase 11.9): reuses the loaded
          record identity; the dialog's save stays authoritative. */}
      {record.state.status === "ready" && id && (
        <AppointmentDialog
          open={bookOpen}
          onOpenChange={setBookOpen}
          prefillPatient={{
            id,
            full_name: record.state.record.patient.full_name,
            op_number: record.state.record.patient.op_number,
            phone: record.state.record.patient.phone,
            email: record.state.record.patient.email,
          }}
          onSaved={() => {
            void queryClient.invalidateQueries({
              queryKey: appointmentsKeys.all(identity),
            })
          }}
        />
      )}
    </div>
  )
}
