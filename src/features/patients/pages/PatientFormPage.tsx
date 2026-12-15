import * as React from "react"
import {
  AlertCircle,
  ArrowLeft,
  ClipboardList,
  FolderOpen,
  HeartPulse,
  Phone,
  TriangleAlert,
  UserRound,
} from "lucide-react"
import type { FieldErrors } from "react-hook-form"
import { Link, useLocation, useNavigate, useParams } from "react-router"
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
import { reportLogEvent, reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { getPhoneForForm } from "@/shared/lib/phone"
import { classifyError } from "@/shared/lib/error-kind"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { ConfirmDialog, FormSection } from "@/shared/ui/composites"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { useShellHeader } from "@/shared/ui/shell"
import { DicebearAvatar } from "@/shared/ui/primitives/dicebear-avatar"
import { motion } from "motion/react"
import { springs } from "@/shared/lib/motion"
import { haptic } from "@/shared/lib/haptics"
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

const FORM_SECTIONS = [
  { id: "pf-details", label: "Patient details", icon: UserRound, dot: "bg-primary" },
  { id: "pf-contact", label: "Contact information", icon: Phone, dot: "bg-cat-teal" },
  { id: "pf-clinical", label: "Medical information", icon: HeartPulse, dot: "bg-danger" },
  { id: "pf-treatments", label: "Treatments", icon: ClipboardList, dot: "bg-cat-violet" },
  { id: "pf-files", label: "Photos & documents", icon: FolderOpen, dot: "bg-text-muted" },
] as const

const MOBILE_FORM_TABS: { id: string; label: string; targets: string[] }[] = [
  { id: "pf-details", label: "Details", targets: ["pf-details"] },
  { id: "pf-contact", label: "Contact", targets: ["pf-contact"] },
  { id: "pf-clinical", label: "Medical", targets: ["pf-clinical"] },
  { id: "pf-treatments", label: "Other", targets: ["pf-treatments", "pf-files"] },
]

const SECTION_BY_FIELD: Record<string, string> = {
  op_number: "pf-details",
  full_name: "pf-details",
  date_of_birth: "pf-details",
  sex: "pf-details",
  phone: "pf-contact",
  phone_secondary: "pf-contact",
  email: "pf-contact",
  address: "pf-contact",
  blood_group: "pf-clinical",
  medical_alerts: "pf-clinical",
  general_notes: "pf-clinical",
}

/**
 * Sticky vertical section navigator (horizontal on small screens) with
 * scroll-aware active highlighting and per-section validation counts.
 */
function FormSectionNav({
  errorCounts,
  active,
  onNavigate,
}: {
  errorCounts: Record<string, number>
  active: string
  onNavigate: (id: string) => void
}) {
  return (
    <nav
      aria-label="Patient form sections"
      className="sticky top-[68px] z-10 hidden lg:block lg:top-20"
    >
      <p className="hidden px-3 pb-1.5 text-xs font-semibold text-text-muted lg:block">
        Patient information
      </p>
      <ol className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
        {FORM_SECTIONS.map((section) => {
          const Icon = section.icon
          const count = errorCounts[section.id] ?? 0
          const isActive = active === section.id
          return (
            <li key={section.id} className="shrink-0 lg:shrink">
              <a
                href={`#${section.id}`}
                aria-current={isActive ? "true" : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  onNavigate(section.id)
                }}
                className={`relative flex h-10 items-center gap-2.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isActive
                    ? "bg-primary-soft font-medium text-primary-hover"
                    : "text-text-muted hover:bg-hover-subtle hover:text-foreground"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-primary"
                  />
                )}
                <Icon
                  aria-hidden="true"
                  className={`size-[18px] shrink-0 ${isActive ? "text-primary-hover" : ""}`}
                />
                {section.label}
                {count > 0 && (
                  <span
                    className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white tabular-nums"
                    aria-label={`${count} validation error${count === 1 ? "" : "s"}`}
                  >
                    {count}
                  </span>
                )}
              </a>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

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
  const { signalFor } = staged
  const { applyProgress } = staged

  const patientForm = usePatientForm({
    record: record.state,
    isNew,
    hasExternalUnsavedChanges: staged.hasPending || treatment.isActive,
  })

  // Session draft for new-patient intake: iOS can terminate or reload
  // the page while the camera/file picker is open, taking unsaved form
  // work with it. Values (never staged File objects, which cannot be
  // serialized) mirror to sessionStorage on every change and restore
  // once on mount. Existing-patient forms never restore — the server
  // record stays authoritative there. Inert in test mode so suites
  // stay hermetic (shared jsdom sessionStorage would leak drafts).
  const draftKey = `dentallife:patient-draft:${identity.userId}:${id ?? "new"}`
  // Restore once per draft key: identity starts anonymous while auth loads,
  // so a boolean latch would consume the restore on the anonymous key and
  // never restore the real user's draft when their identity lands.
  const draftRestoredForRef = React.useRef<string | null>(null)
  // Set on confirmed save: the watch below must not rewrite the draft that
  // clear-on-save removed (form.reset(values) after a save re-notifies
  // watchers synchronously and would resurrect the just-saved patient as
  // the next new-patient prefill).
  const draftSavedRef = React.useRef(false)
  React.useEffect(() => {
    if (import.meta.env.MODE === "test") return
    if (draftSavedRef.current) return
    if (!isNew || !patientForm.initialized || draftRestoredForRef.current === draftKey) return
    draftRestoredForRef.current = draftKey
    try {
      const raw = sessionStorage.getItem(draftKey)
      if (!raw) return
      const draft = JSON.parse(raw) as Partial<PatientFormValues>
      if (draft && typeof draft === "object") {
        patientForm.form.reset({ ...patientForm.form.getValues(), ...draft })
      }
    } catch {
      // Corrupt/unavailable draft: start clean.
    }
  }, [isNew, patientForm.initialized, patientForm.form, draftKey])
  React.useEffect(() => {
    if (import.meta.env.MODE === "test") return
    if (!isNew || !patientForm.initialized) return
    const sub = patientForm.form.watch((values) => {
      if (draftSavedRef.current) return
      try {
        sessionStorage.setItem(draftKey, JSON.stringify(values))
      } catch {
        // Quota or private-mode storage: draft is best-effort only.
      }
    })
    return () => sub.unsubscribe()
  }, [isNew, patientForm.initialized, patientForm.form, draftKey])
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

  const [isMobileForm, setIsMobileForm] = React.useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches,
  )
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)")
    const onChange = () => setIsMobileForm(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  const [activeSection, setActiveSection] = React.useState("pf-details")
  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSection(entry.target.id)
        }
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0 },
    )
    for (const section of FORM_SECTIONS) {
      const el = document.getElementById(section.id)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [isNew, record.state.status])
  const navigateToSection = React.useCallback((sectionId: string) => {
    setActiveSection(sectionId)
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const section = document.getElementById(sectionId)
    if (section) {
      // scroll-margin is respected by scrollIntoView in the shell's nested
      // scroller; without it section headings land under the sticky shell
      // header (and, below lg, the sticky mobile tab bar).
      section.style.scrollMarginTop =
        window.innerWidth < 1024 ? "8rem" : "6.5rem"
      section.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "start" })
    }
    window.history.replaceState(null, "", `#${sectionId}`)
  }, [])
  const mobileTabRefs = React.useRef(new Map<string, HTMLButtonElement>())
  const activeMobileTab =
    activeSection === "pf-treatments" || activeSection === "pf-files"
      ? "pf-treatments"
      : activeSection
  React.useEffect(() => {
    mobileTabRefs.current
      .get(activeMobileTab)
      ?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
  }, [activeMobileTab])
  const handleCancelRequest = React.useCallback(() => {
    if (hasUnsavedChanges) {
      setCancelOpen(true)
      return
    }
    navigate(isNew ? "/patients" : `/patients/${id}`)
  }, [hasUnsavedChanges, id, isNew, navigate])

  const headerConfig = React.useMemo(
    () => ({
      title: isMobileForm
        ? isNew
          ? "New patient"
          : "Edit patient"
        : isNew
          ? "Register patient"
          : "Edit",
      breadcrumbs: [{ label: "Patients", href: "/patients" }],
      headerActions: isMobileForm ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 px-2.5 text-sm font-semibold"
          onClick={handleCancelRequest}
        >
          Cancel
        </Button>
      ) : (
        <PatientHeaderActions
          isNew={isNew}
          isArchived={archived}
          onBookAppointment={() => setBookOpen(true)}
          onArchive={() => setArchiveOpen(true)}
          onRestore={() => setRestoreOpen(true)}
        />
      ),
    }),
    [archived, handleCancelRequest, isMobileForm, isNew],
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
        window.requestAnimationFrame(() => document.getElementById(FIELD_DOM_ID.op_number)?.focus())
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
      draftSavedRef.current = true
      if (treatments.length > 0) {
        reportTelemetryEvent("treatment_workflow_completed", {
          count_bucket: treatments.length > 1 ? "multiple" : "one",
        })
      }
      try {
        sessionStorage.removeItem(draftKey)
      } catch {
        // Non-critical cleanup.
      }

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
      // Belt-and-braces with draftSavedRef: if the reset's watch notification
      // lands after this block, the latch ignores it; if it landed during
      // reset, this second removal clears it.
      try {
        sessionStorage.removeItem(draftKey)
      } catch {
        // Non-critical cleanup.
      }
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
        reportLogEvent({
          level: "error",
          operation: "patient.save",
          outcome: "uncertain",
        })
        // The save may have committed before the connection failed. Hold a
        // critical-operation registration until the outcome is reconciled
        // (record reload / next authoritative save) and tell the user plainly.
        uncertainEndRef.current?.()
        uncertainEndRef.current = beginCriticalOperation("uncertain-mutation")
        const message =
          "Connection lost during save — this change may or may not have been saved. Your entries are still here; reconnect, then reload the record to check before saving again."
        setSaveError(message)
        notifyError(message)
      } else if (classifyError(err).kind === "forbidden") {
        // Access was revoked mid-edit: entries stay on screen (and in
        // the session draft for new patients) — never silently drop work.
        const message =
          "Your access changed. Contact the administrator. Your entries on this screen are kept."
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

  const focusFirstInvalid = React.useCallback(() => {
    const firstKey = (
      Object.keys(form.formState.errors) as (keyof PatientFormValues)[]
    )[0]
    const domId = firstKey ? FIELD_DOM_ID[firstKey] : undefined
    const target = domId ? document.getElementById(domId) : null
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" })
      ;(target as HTMLElement).focus?.()
    }
  }, [form.formState.errors])

  const onInvalidSubmit = (_errors: FieldErrors<PatientFormValues>) => {
    focusFirstInvalid()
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
        uploadPatientFileBatch(targetPatientId, items, applyProgress, signalFor),
      )
      if (result.succeeded > 0) await refreshFiles()
      return result
    },
    [applyProgress, refreshFiles, signalFor],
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

  const persistedPatient =
    record.state.status === "ready" ? record.state.record.patient : null
  const guardianNote =
    persistedPatient?.medical_alerts?.match(/Guardian:[^;\n]+/i)?.[0]?.trim() ?? null
  const sectionErrorCounts = formErrors.reduce<Record<string, number>>(
    (acc, entry) => {
      const section = SECTION_BY_FIELD[entry.key]
      if (section) acc[section] = (acc[section] ?? 0) + 1
      return acc
    },
    {},
  )
  if (opConflict) {
    formErrors.push({
      key: "op_conflict",
      domId: "op-number",
      message: `OP number ${form.getValues("op_number").trim()} is already used by ${opConflict.full_name}${opConflict.archived ? " (archived)" : ""}.`,
    })
  }

  return (
    <div className="patient-form-scope flex flex-col">
      <PatientFormAlerts isOnline={isOnline} saveError={saveError} />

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
        <div className="w-full px-4 pt-4 pb-24 sm:px-6 sm:pt-6 sm:pb-6">
          <div className="hidden flex-wrap items-start justify-between gap-x-6 gap-y-3 lg:flex">
            <div className="min-w-0">
              <Link
                to={isNew ? "/patients" : `/patients/${id}`}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-text-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft aria-hidden="true" className="size-3.5" />
                {isNew ? "Back to patients" : "Back to patient"}
              </Link>
              <div className="mt-1.5 flex items-center gap-3">
                {!isNew && persistedPatient && (
                  <DicebearAvatar
                    id={persistedPatient.id}
                    name={persistedPatient.full_name}
                    className="size-11 shrink-0 rounded-xl"
                  />
                )}
                <div className="min-w-0">
                  <h1 className="font-heading text-2xl leading-7 font-semibold tracking-[-0.02em]">
                    {isNew ? "Register patient" : "Edit patient"}
                  </h1>
                  {!isNew && persistedPatient ? (
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-text-muted">
                      <span className="font-medium text-text">
                        {persistedPatient.full_name}
                      </span>
                      <Badge variant="neutral" className="tabular-nums">
                        OP {persistedPatient.op_number}
                      </Badge>
                      {ageLabel && <span>{ageLabel}</span>}
                      {persistedPatient.sex && <span>{persistedPatient.sex}</span>}
                      {persistedPatient.blood_group && (
                        <span>Blood {persistedPatient.blood_group}</span>
                      )}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[13px] text-text-muted">
                      Essential details first — anything else can be added later.
                    </p>
                  )}
                </div>
              </div>
            </div>
            {guardianNote ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-low px-2.5 py-1.5 text-xs font-medium text-text-muted">
                <UserRound aria-hidden="true" className="size-3.5" />
                {guardianNote}
              </span>
            ) : persistedPatient?.medical_alerts ? (
              <div className="w-full max-w-md rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 sm:ml-auto sm:w-auto">
                <p className="text-[13px] font-semibold text-warning-text">
                  Medical alerts
                </p>
                <p className="mt-0.5 text-[13px] whitespace-pre-wrap">
                  {persistedPatient.medical_alerts}
                </p>
              </div>
            ) : null}
          </div>

        {!isNew && persistedPatient && (
          <div className="flex items-center gap-3 lg:hidden">
            <DicebearAvatar
              id={persistedPatient.id}
              name={persistedPatient.full_name}
              className="size-11 shrink-0 rounded-xl"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{persistedPatient.full_name}</p>
              <p className="truncate text-[13px] text-text-muted tabular-nums">
                OP {persistedPatient.op_number}
                {ageLabel ? ` · ${ageLabel.split(" recorded")[0]}` : ""}
                {persistedPatient.sex ? ` · ${persistedPatient.sex}` : ""}
                {persistedPatient.blood_group ? ` · Blood ${persistedPatient.blood_group}` : ""}
              </p>
              {persistedPatient.medical_alerts && (
                <p className="mt-0.5 flex items-center gap-1 text-[13px] font-medium text-warning-text">
                  <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
                  Medical alert recorded
                </p>
              )}
            </div>
          </div>
        )}

        <div className="sticky top-0 z-20 -mx-4 mt-4 border-b border-border bg-surface/95 px-4 backdrop-blur lg:hidden">
          <div
            role="tablist"
            aria-label="Patient form sections"
            className="flex gap-1 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {MOBILE_FORM_TABS.map((tab) => {
              const active = activeMobileTab === tab.id
              const count = tab.targets.reduce(
                (sum, targetId) => sum + (sectionErrorCounts[targetId] ?? 0),
                0,
              )
              return (
                <button
                  key={tab.id}
                  ref={(node) => {
                    if (node) mobileTabRefs.current.set(tab.id, node)
                    else mobileTabRefs.current.delete(tab.id)
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={tab.targets[0]}
                  onClick={() => {
                    haptic("selection")
                    navigateToSection(tab.targets[0])
                  }}
                  className={`relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "font-semibold text-primary-hover"
                      : "font-medium text-text-muted hover:text-text"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="patient-form-tab-pill"
                      transition={springs.responsive}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-primary-soft"
                    />
                  )}
                  <span className="relative">{tab.label}</span>
                  {count > 0 && (
                    <span className="relative inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white tabular-nums">
                      {count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:mt-6 lg:grid-cols-[200px_minmax(0,1fr)]">
            <FormSectionNav
              errorCounts={sectionErrorCounts}
              active={activeSection}
              onNavigate={navigateToSection}
            />
            <div className="min-w-0 space-y-4">
          <div className="rounded-xl border border-border bg-surface p-4 shadow-none sm:p-6">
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
          <div className="rounded-xl border border-border bg-surface p-4 shadow-none sm:p-6">
            <PatientContactSection
              form={form}
              selectedPhoneCountry={selectedPhoneCountry}
              selectedSecondaryPhoneCountry={selectedSecondaryPhoneCountry}
              onPhoneCountryChange={setPhoneCountry}
              onSecondaryPhoneCountryChange={setSecondaryPhoneCountry}
            />
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-none sm:p-6">
            <PatientClinicalSection
              form={form}
              watchedBloodGroup={watchedBloodGroup}
            />
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-none sm:p-6">
            <TreatmentDoneSection
              draft={treatment.draft}
              onDraftChange={treatment.setDraft}
            />
          </div>
          <div className="rounded-xl border border-border bg-surface p-4 shadow-none sm:p-6">
            <FormSection
              id="pf-files"
              title="Photos & documents"
              description="Radiographs, intraoral photos, and consent forms."
              icon={FolderOpen}
                iconClassName="text-text-muted"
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
          </div>
        </div>

        <PatientFormFooter
          saving={saving}
          dirty={hasUnsavedChanges}
          lastSavedText={lastSavedText}
          isNew={isNew}
          errorCount={formErrors.length}
          onReviewErrors={focusFirstInvalid}
          keyboardOffset={keyboardOffset}
          onCancel={handleCancelRequest}
        />
      </form>

      {/* Unsaved changes confirm on Cancel */}
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Leave without saving?"
        description="Your unsaved changes will be lost."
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
        description="Your unsaved changes will be lost."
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
