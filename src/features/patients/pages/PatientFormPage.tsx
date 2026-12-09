import * as React from "react"
import { AlertCircle } from "lucide-react"
import { useLocation, useNavigate, useParams } from "react-router"
import { useAuth } from "@/features/auth"
import {
  deletePatientFile,
  PhotosDocumentsSection,
  uploadPatientFileBatch,
  useStagedPatientFiles,
  type SavedPatientFile,
  type StagedPatientFile,
} from "@/features/patient-files"
import {
  recordTreatmentDraft,
  TreatmentDoneSection,
  useTreatmentDraft,
} from "@/features/treatments"
import { isSupabaseConfigured } from "@/shared/config/env"
import {
  formatCurrentTime12hInKolkata,
} from "@/shared/lib/date"
import { getPhoneForForm } from "@/shared/lib/phone"
import { notifyError, notifySuccess, notifyWarning } from "@/shared/lib/toast"
import { ConfirmDialog } from "@/shared/ui/composites"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { usePatientSearch, useShellHeader } from "@/shared/ui/shell"
import { archivePatient, restorePatient, savePatient } from "../api/patients"
import { classifyNewPatientPrefill } from "../api/patient-search"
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
import { usePatientForm } from "../hooks/usePatientForm"
import { usePatientRecord } from "../hooks/usePatientRecord"
import { useUnsavedChanges } from "../hooks/useUnsavedChanges"
import { FIELD_DOM_ID, type PatientFormValues } from "../model/patient-form"

export function PatientFormPage() {
  const { id } = useParams<{ id: string }>()
  const isNew = !id
  const { can, canDeletePatientFile } = useAuth()
  const canEditOpNumber = isNew || can("patients.change_op_number")
  const navigate = useNavigate()
  const location = useLocation()

  const isOnline = useNetworkStatus()
  const keyboardOffset = useKeyboardOffset()

  const record = usePatientRecord({ patientId: id, isNew })
  const { refreshFiles, dropFile, patchPatient } = record
  const patientForm = usePatientForm({ record: record.state, isNew })
  const {
    form,
    initialized,
    registrationDate,
    setRegistrationDate,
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
    isRegistrationDateDirty,
    markSaved,
  } = patientForm

  const treatment = useTreatmentDraft()
  const staged = useStagedPatientFiles()
  const { applyProgress } = staged

  const [saving, setSaving] = React.useState(false)
  const [lastSavedText, setLastSavedText] = React.useState<string | null>(null)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [archiveOpen, setArchiveOpen] = React.useState(false)
  const [restoreOpen, setRestoreOpen] = React.useState(false)
  const [cancelOpen, setCancelOpen] = React.useState(false)
  const errorSummaryRef = React.useRef<HTMLDivElement>(null)
  const submittingRef = React.useRef(false)

  const hasUnsavedChanges =
    form.formState.isDirty ||
    staged.hasPending ||
    treatment.isActive ||
    isRegistrationDateDirty
  const { blocker, allowLeave } = useUnsavedChanges(hasUnsavedChanges)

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
      headerActions: (
        <PatientHeaderActions
          isNew={isNew}
          isArchived={archived}
          onFindPatient={() => openPatientSearch?.()}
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

    if (!navigator.onLine) {
      const message =
        "Could not save. Check your internet connection and try again."
      setSaveError(message)
      notifyError(message)
      return
    }

    submittingRef.current = true
    setSaving(true)
    try {
      const result = await savePatient({
        patientId: id,
        isNew,
        input: {
          ...values,
          address: values.address ?? "",
          medical_alerts: values.medical_alerts ?? "",
          general_notes: values.general_notes ?? "",
          registrationDate,
        },
      })

      if (!result.ok) {
        setOpConflict(result.opConflict)
        window.requestAnimationFrame(() => errorSummaryRef.current?.focus())
        return
      }

      const patientId = result.patientId

      let treatmentError: string | null = null
      try {
        await recordTreatmentDraft(patientId, treatment.draft)
      } catch (err) {
        treatmentError =
          err instanceof Error ? err.message : "Treatment insert failed."
      }
      if (!treatmentError && treatment.isActive) {
        treatment.reset()
      }

      let uploadFailed = 0
      const stagedSnapshot = staged.files
      if (stagedSnapshot.length > 0) {
        const uploads = await uploadPatientFileBatch(
          patientId,
          stagedSnapshot,
          applyProgress,
        )
        uploadFailed = uploads.failed
      }

      if (treatmentError) {
        notifyError(`Patient saved, but treatments failed: ${treatmentError}`)
      }

      if (uploadFailed > 0) {
        allowLeave()
        notifyError(
          `Patient saved, but ${uploadFailed} ${uploadFailed === 1 ? "file" : "files"} could not upload. Click Try again below.`,
        )
        if (isNew) {
          navigate(`/patients/${patientId}`, { replace: true })
        } else if (stagedSnapshot.length > uploadFailed) {
          await refreshFiles()
        }
        return
      }

      setLastSavedText(`Saved ${formatCurrentTime12hInKolkata()}`)
      notifySuccess("Patient saved")
      form.reset(values)
      markSaved()

      if (isNew) {
        allowLeave()
        navigate(`/patients/${patientId}`, { replace: true })
      } else if (stagedSnapshot.length > 0) {
        await refreshFiles()
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not save. Check your internet connection and try again."
      setSaveError(message)
      notifyError(message)
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  const onInvalidSubmit = () => {
    window.requestAnimationFrame(() => {
      errorSummaryRef.current?.focus()
    })
  }

  const handleArchivePatient = async () => {
    if (!isSupabaseConfigured || !id) return
    try {
      await archivePatient(id)
      allowLeave()
      notifySuccess("Patient archived")
      navigate("/patients")
    } catch (err) {
      notifyError(
        err instanceof Error ? err.message : "Could not archive patient.",
      )
    }
  }

  const handleRestorePatient = async () => {
    if (!isSupabaseConfigured || !id) return
    try {
      await restorePatient(id)
      patchPatient({ archived_at: null })
      notifySuccess("Patient restored")
    } catch (err) {
      notifyError(
        err instanceof Error ? err.message : "Could not restore patient.",
      )
    }
  }

  const deleteSavedPatientFile = React.useCallback(
    async (file: SavedPatientFile) => {
      if (!isSupabaseConfigured || !canDeletePatientFile(file)) return false
      const result = await deletePatientFile(file)
      if (!result.ok) {
        notifyError(result.message)
        return false
      }
      dropFile(file.id)
      if (result.warning) notifyWarning(result.warning)
      else notifySuccess("Photo removed")
      return true
    },
    [canDeletePatientFile, dropFile],
  )

  const uploadStagedBatch = React.useCallback(
    async (targetPatientId: string, items: StagedPatientFile[]) => {
      const result = await uploadPatientFileBatch(
        targetPatientId,
        items,
        applyProgress,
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
        {/* Patient details lead; treatments and clinical files share the secondary column. */}
        <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-12 lg:gap-x-3 lg:gap-y-3 lg:p-4">
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7 lg:col-start-1 lg:row-start-1">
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
            <PatientContactSection
              form={form}
              selectedPhoneCountry={selectedPhoneCountry}
              selectedSecondaryPhoneCountry={selectedSecondaryPhoneCountry}
              onPhoneCountryChange={setPhoneCountry}
              onSecondaryPhoneCountryChange={setSecondaryPhoneCountry}
            />
            <PatientClinicalSection
              form={form}
              watchedBloodGroup={watchedBloodGroup}
            />
          </div>

          {/* Treatment and clinical files */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-5 lg:col-start-8 lg:row-start-1">
            <TreatmentDoneSection
              draft={treatment.draft}
              onDraftChange={treatment.setDraft}
            />
            <div className="flex min-w-0 flex-col">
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
            </div>
          </div>
        </div>

        <PatientFormFooter
          saving={saving}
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
    </div>
  )
}
