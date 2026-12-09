import * as React from "react"
import { useAuth } from "@/features/auth"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, Check, MoreVertical, Search, WifiOff } from "lucide-react"
import { Controller, useForm, useWatch } from "react-hook-form"
import {
  Link,
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
} from "react-router"
import { z } from "zod"
import {
  ConfirmDialog,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import {
  usePatientSearch,
  useShellHeader,
} from "@/shared/ui/shell"
import {
  PhotosDocumentsSection,
  type SavedPatientFile,
  type StagedPatientFile,
} from "@/features/patient-files"
import {
  TreatmentDoneSection,
  type TreatmentDraft,
} from "@/features/treatments"
import { DateInputWithPicker } from "@/features/patients/components/DateInputWithPicker"
import { InternationalPhoneInput } from "@/features/patients/components/InternationalPhoneInput"
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/primitives/alert"
import { Field, FieldError, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { RadioGroup, RadioGroupItem } from "@/shared/ui/primitives/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Skeleton } from "@/shared/ui/primitives/skeleton"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { isValidPhoneNumber } from "libphonenumber-js/min"
import { BLOOD_GROUPS, SEX_OPTIONS, isValidEmail } from "@/features/clinical-records"
import {
  formatCurrentTime12hInKolkata,
  formatDateIN,
  getTodayInKolkata,
} from "@/shared/lib/date"
import { classifyNewPatientPrefill } from "@/features/patients/api/patient-search"
import {
  archivePatientRecord,
  checkOpAvailability,
  deletePatientFile,
  loadPatientRecord,
  savePatientRecord,
  uploadPatientFileBatch,
  type PatientFileUploadProgress,
} from "@/features/patients/api/patient-record"
import { isSupabaseConfigured } from "@/shared/config/env"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import {
  DEFAULT_PHONE_COUNTRY,
  getPhoneForForm,
  getCountryForPhone,
} from "@/shared/lib/phone"
import { cn } from "@/shared/lib/utils"

const patientSchema = z.object({
  op_number: z.string().trim().min(1, "Enter OP number, e.g. 2026-0418."),
  full_name: z.string().trim().min(1, "Enter patient name."),
  age_years: z
    .string()
    .trim()
    .refine(
      (v) =>
        v === "" || (/^\d+$/.test(v) && Number(v) >= 0 && Number(v) <= 125),
      "Enter age between 0 and 125.",
    ),
  sex: z.string().optional(),
  phone: z
    .string()
    .min(1, "Enter a phone number.")
    .refine(
      (value) => isValidPhoneNumber(value),
      "Check the country code and phone number.",
    ),
  phone_secondary: z
    .string()
    .refine(
      (v) => v === "" || isValidPhoneNumber(v),
      "Check the country code and phone number.",
    ),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidEmail(v), "Enter a valid email address."),
  address: z.string().optional(),
  blood_group: z.string().optional(),
  medical_alerts: z.string().optional(),
  general_notes: z.string().optional(),
})

type PatientFormValues = z.infer<typeof patientSchema>

const FIELD_DOM_ID: Record<keyof PatientFormValues, string> = {
  op_number: "op-number",
  full_name: "full-name",
  age_years: "age-years",
  sex: "sex-group",
  phone: "phone",
  phone_secondary: "phone-secondary",
  email: "email",
  address: "address",
  blood_group: "blood-group",
  medical_alerts: "medical-alerts",
  general_notes: "additional-notes",
}

export function PatientFormPage() {
  const { id } = useParams<{ id: string }>()
  const isNew = !id
  const { can, canDeletePatientFile } = useAuth()
  const canEditOpNumber = isNew || can("patients.change_op_number")
  const navigate = useNavigate()
  const location = useLocation()

  const errorSummaryRef = React.useRef<HTMLDivElement>(null)
  const allowLeaveRef = React.useRef(false)

  const [isOnline, setIsOnline] = React.useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  )
  const [keyboardOffset, setKeyboardOffset] = React.useState(0)

  const [loading, setLoading] = React.useState(!isNew)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [lastSavedText, setLastSavedText] = React.useState<string | null>(null)
  const [saveErrorBanner, setSaveErrorBanner] = React.useState<string | null>(
    null,
  )
  const [registrationDate, setRegistrationDate] =
    React.useState(getTodayInKolkata)
  const [phoneCountry, setPhoneCountry] = React.useState(DEFAULT_PHONE_COUNTRY)
  const [secondaryPhoneCountry, setSecondaryPhoneCountry] = React.useState(
    DEFAULT_PHONE_COUNTRY,
  )

  const [opConflict, setOpConflict] = React.useState<{
    id: string
    full_name: string
    archived: boolean
  } | null>(null)

  const treatmentDraftRef = React.useRef<TreatmentDraft>({
    selected: [],
    otherDescription: "",
    date: getTodayInKolkata(),
  })
  const hasTreatmentDraftRef = React.useRef(false)
  const [hasTreatmentDraft, setHasTreatmentDraft] = React.useState(false)
  const [treatmentResetKey, setTreatmentResetKey] = React.useState(0)

  const [savedFiles, setSavedFiles] = React.useState<SavedPatientFile[]>([])
  const [stagedFiles, setStagedFiles] = React.useState<StagedPatientFile[]>([])
  const [visits, setVisits] = React.useState<
    Array<{ id: string; visited_at: string }>
  >([])

  const updateTreatmentDraft = React.useCallback((draft: TreatmentDraft) => {
    treatmentDraftRef.current = draft
    const isActive = draft.selected.length > 0
    if (hasTreatmentDraftRef.current !== isActive) {
      hasTreatmentDraftRef.current = isActive
      setHasTreatmentDraft(isActive)
    }
  }, [])

  const [archiveConfirmOpen, setArchiveConfirmOpen] = React.useState(false)
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false)

  const form = useForm<PatientFormValues>({
    resolver: zodResolver(patientSchema),
    mode: "onBlur",
    defaultValues: {
      op_number: "",
      full_name: "",
      age_years: "",
      sex: "",
      phone: "",
      phone_secondary: "",
      email: "",
      address: "",
      blood_group: "",
      medical_alerts: "",
      general_notes: "",
    },
  })
  const watchedFullName = useWatch({
    control: form.control,
    name: "full_name",
  })?.trim()
  const watchedSex = useWatch({ control: form.control, name: "sex" })
  const watchedBloodGroup = useWatch({
    control: form.control,
    name: "blood_group",
  })
  const watchedPhone = useWatch({ control: form.control, name: "phone" })
  const watchedPhoneSecondary = useWatch({
    control: form.control,
    name: "phone_secondary",
  })
  const selectedPhoneCountry = getCountryForPhone(
    watchedPhone ?? "",
    phoneCountry,
  )
  const selectedSecondaryPhoneCountry = getCountryForPhone(
    watchedPhoneSecondary ?? "",
    secondaryPhoneCountry,
  )

  // Online / offline detection
  React.useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
    }
  }, [])

  // Keep sticky footer above mobile on-screen keyboard
  React.useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const diff = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      setKeyboardOffset(diff > 80 ? diff : 0)
    }
    vv.addEventListener("resize", update)
    vv.addEventListener("scroll", update)
    return () => {
      vv.removeEventListener("resize", update)
      vv.removeEventListener("scroll", update)
    }
  }, [])

  // Prefill from empty search state on /patients/new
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

  const hasUnsavedChanges =
    form.formState.isDirty ||
    stagedFiles.some((f) => f.status !== "uploaded") ||
    hasTreatmentDraft

  // Warn on tab close
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !allowLeaveRef.current) {
        e.preventDefault()
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [hasUnsavedChanges])

  // Warn on route change
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedChanges &&
      !allowLeaveRef.current &&
      currentLocation.pathname !== nextLocation.pathname,
  )

  const loadPatient = React.useCallback(async () => {
    if (isNew || !id || !isSupabaseConfigured) return
    setLoading(true)
    setLoadError(null)
    try {
      const record = await loadPatientRecord(id)
      const p = record.patient
      const phone = getPhoneForForm(p.phone)
      const phoneSecondary = getPhoneForForm(p.phone_secondary)
      setVisits(record.visits)
      setRegistrationDate(record.registrationDate)
      setPhoneCountry(getCountryForPhone(phone, DEFAULT_PHONE_COUNTRY))
      setSecondaryPhoneCountry(
        getCountryForPhone(phoneSecondary, DEFAULT_PHONE_COUNTRY),
      )
      form.reset({
        op_number: p.op_number ?? "",
        full_name: p.full_name ?? "",
        age_years: p.age_years !== null ? String(p.age_years) : "",
        sex: p.sex ?? "",
        phone,
        phone_secondary: phoneSecondary,
        email: p.email ?? "",
        address: p.address ?? "",
        blood_group: p.blood_group ?? "",
        medical_alerts: p.medical_alerts ?? "",
        general_notes: p.general_notes ?? "",
      })
      setSavedFiles(record.files)
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to load patient record.",
      )
    } finally {
      setLoading(false)
    }
  }, [
    id,
    isNew,
    form,
    setRegistrationDate,
    setPhoneCountry,
    setSecondaryPhoneCountry,
  ])

  React.useEffect(() => {
    const timer = window.setTimeout(() => void loadPatient(), 0)
    return () => window.clearTimeout(timer)
  }, [loadPatient])

  const checkOpUniqueness = async (opVal: string): Promise<boolean> => {
    if (!isSupabaseConfigured) return true
    const conflict = await checkOpAvailability(opVal, id)
    setOpConflict(conflict)
    return conflict === null
  }

  const handleFileProgress = React.useCallback(
    (update: PatientFileUploadProgress) => {
      if (update.status === "uploaded") {
        setStagedFiles((prev) => {
          const item = prev.find((f) => f.localId === update.localId)
          if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl)
          return prev.filter((f) => f.localId !== update.localId)
        })
        return
      }
      setStagedFiles((prev) =>
        prev.map((f) =>
          f.localId === update.localId
            ? {
                ...f,
                status: update.status,
                progress: update.progress,
                error: update.error,
              }
            : f,
        ),
      )
    },
    [setStagedFiles],
  )

  const uploadStagedBatch = React.useCallback(
    async (
      targetPatientId: string,
      items: StagedPatientFile[],
    ): Promise<{ succeeded: number; failed: number }> => {
      const res = await uploadPatientFileBatch(
        targetPatientId,
        items,
        handleFileProgress,
      )
      if (res.succeeded > 0) {
        await loadPatient()
      }
      return res
    },
    [handleFileProgress, loadPatient],
  )

  const deleteSavedPatientFile = React.useCallback(
    async (file: SavedPatientFile) => {
      if (!isSupabaseConfigured || !canDeletePatientFile(file)) return false
      const res = await deletePatientFile(file)
      if (!res.ok) {
        notifyError(res.message)
        return false
      }
      setSavedFiles((prev) => prev.filter((item) => item.id !== file.id))
      return true
    },
    [canDeletePatientFile],
  )

  const onSubmit = async (values: PatientFormValues) => {
    if (!isSupabaseConfigured) return
    if (!canEditOpNumber && values.op_number !== form.formState.defaultValues?.op_number) {
      notifyError("Only administrators can change a patient OP number.")
      return
    }
    setSaveErrorBanner(null)

    if (!navigator.onLine) {
      const msg =
        "Could not save. Check your internet connection and try again."
      setSaveErrorBanner(msg)
      notifyError(msg)
      return
    }

    setSaving(true)
    try {
      const result = await savePatientRecord({
        patientId: id,
        isNew,
        input: {
          ...values,
          address: values.address ?? "",
          medical_alerts: values.medical_alerts ?? "",
          general_notes: values.general_notes ?? "",
          registrationDate,
        },
        treatmentDraft: treatmentDraftRef.current,
        stagedFiles,
        onFileProgress: handleFileProgress,
      })

      if (!result.ok) {
        setOpConflict(result.opConflict)
        setSaving(false)
        window.requestAnimationFrame(() => errorSummaryRef.current?.focus())
        return
      }

      const patientId = result.patientId

      if (result.treatmentError) {
        notifyError(
          `Patient saved, but treatments failed: ${result.treatmentError}`,
        )
      } else if (treatmentDraftRef.current.selected.length > 0) {
        treatmentDraftRef.current = {
          selected: [],
          otherDescription: "",
          date: getTodayInKolkata(),
        }
        hasTreatmentDraftRef.current = false
        setHasTreatmentDraft(false)
        setTreatmentResetKey((key) => key + 1)
      }

      if (result.uploadFailed > 0) {
        allowLeaveRef.current = true
        notifyError(
          `Patient saved, but ${result.uploadFailed} ${result.uploadFailed === 1 ? "file" : "files"} could not upload. Click Try again below.`,
        )
        if (isNew && patientId) {
          navigate(`/patients/${patientId}`, { replace: true })
        }
        return
      }

      setLastSavedText(`Saved ${formatCurrentTime12hInKolkata()}`)
      notifySuccess("Patient saved")
      form.reset(values)

      if (isNew && patientId) {
        allowLeaveRef.current = true
        navigate(`/patients/${patientId}`, { replace: true })
      } else {
        await loadPatient()
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Could not save. Check your internet connection and try again."
      setSaveErrorBanner(msg)
      notifyError(msg)
    } finally {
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
      await archivePatientRecord(id)
      allowLeaveRef.current = true
      notifySuccess("Patient archived")
      navigate("/patients")
    } catch (err) {
      notifyError(
        err instanceof Error ? err.message : "Could not archive patient.",
      )
    }
  }

  const openPatientSearch = usePatientSearch()
  const shellHeaderConfig = React.useMemo(
    () => ({
      title: isNew ? "New Patient" : watchedFullName || "Patient",
      headerActions: (
        <div className="flex items-center gap-3">
          {/* Letterhead in headerActions (hidden below lg, adds 0 extra vertical space) */}
          <div className="hidden lg:flex items-center gap-2 text-right">
            <img
              src="/brand-assets/logo-no-bg.webp"
              alt="DentalLife Hospital"
              width={24}
              height={24}
              className="size-6 shrink-0 rounded object-contain"
            />
            <span className="text-base font-semibold text-foreground whitespace-nowrap">
              DentalLife Hospital
            </span>
            <span className="text-base text-muted-foreground whitespace-nowrap">
              · Dr. Premalatha M., MDS
            </span>
          </div>

          <Button
            type="button"
            variant="secondary"
            className="h-11 min-h-[44px] gap-2 px-3 text-base font-semibold"
            onClick={() => openPatientSearch?.()}
          >
            <Search className="size-4" aria-hidden="true" />
            <span>Find patient</span>
          </Button>

          {!isNew && (
            <Menu>
              <MenuTrigger asChild>
                <Button
                  variant="secondary"
                  className="h-11 min-h-[44px] gap-1 px-3 text-base"
                  aria-label="More actions"
                >
                  <MoreVertical className="size-4" aria-hidden="true" />
                  <span>More</span>
                </Button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem
                  onSelect={() => setArchiveConfirmOpen(true)}
                  className="min-h-[44px] text-base text-(--shell-danger) data-[highlighted]:text-(--shell-danger)"
                >
                  Archive patient
                </MenuItem>
              </MenuContent>
            </Menu>
          )}
        </div>
      ),
    }),
    [isNew, watchedFullName, openPatientSearch, setArchiveConfirmOpen],
  )
  useShellHeader(shellHeaderConfig)

  if (loading) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="p-4">
        <Alert variant="destructive">
          <AlertCircle className="size-5" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-base">
            <span>{loadError}</span>
            <Button
              variant="secondary"
              className="h-11 min-h-[44px] px-4 text-base"
              onClick={loadPatient}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  const registeredDisplay = formatDateIN(registrationDate)

  const formErrorsList: {
    key: string
    domId: string
    message: string
  }[] = []
  const errEntries = Object.entries(form.formState.errors) as [
    keyof PatientFormValues,
    { message?: string } | undefined,
  ][]
  for (const [key, err] of errEntries) {
    if (err?.message) {
      formErrorsList.push({
        key,
        domId: FIELD_DOM_ID[key],
        message: err.message,
      })
    }
  }
  if (opConflict) {
    formErrorsList.push({
      key: "op_conflict",
      domId: "op-number",
      message: `OP number ${form.getValues("op_number").trim()} is already used by ${opConflict.full_name}${opConflict.archived ? " (archived)" : ""}.`,
    })
  }

  const opField = form.register("op_number", {
    onBlur: (e) => checkOpUniqueness(e.target.value),
  })
  return (
    <div className="patient-form-scope flex flex-col">
      {/* Compact top alerts (offline / error summary / save error) */}
      {(!isOnline || formErrorsList.length > 0 || saveErrorBanner) && (
        <div className="shrink-0 flex flex-col gap-2 px-4 pt-4">
          {!isOnline && (
            <Alert variant="destructive" role="status" className="py-2">
              <WifiOff className="size-4" aria-hidden="true" />
              <AlertTitle className="text-base font-bold">
                You are offline
              </AlertTitle>
              <AlertDescription className="text-base">
                Your typed information is safe. Check your internet connection
                and try saving again.
              </AlertDescription>
            </Alert>
          )}

          {formErrorsList.length > 0 && (
            <div
              ref={errorSummaryRef}
              tabIndex={-1}
              role="alert"
              aria-labelledby="error-summary-title"
              className="rounded-md border border-destructive bg-[var(--color-danger-soft)] px-4 py-2.5 text-[var(--color-danger-text)] outline-none"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span
                  id="error-summary-title"
                  className="inline-flex items-center gap-1.5 text-base font-bold"
                >
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  Please fix {formErrorsList.length}{" "}
                  {formErrorsList.length === 1 ? "thing" : "things"}:
                </span>
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {formErrorsList.map((item) => (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => {
                          const target = document.getElementById(item.domId)
                          target?.focus()
                          target?.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                          })
                        }}
                        className="text-left text-base font-semibold underline cursor-pointer"
                      >
                        {item.message}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {saveErrorBanner && (
            <Alert variant="destructive" className="py-2">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription className="text-base font-medium">
                {saveErrorBanner}
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}

      <form
        id="patient-record-form"
        autoComplete="off"
        onSubmit={(event) => void form.handleSubmit(onSubmit, onInvalidSubmit)(event)}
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
            {/* SECTION: PATIENT */}
            <section
              aria-labelledby="patient-section-title"
              className="flex min-w-0 flex-col gap-3 lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-primary/25 pb-2">
                <h2 id="patient-section-title" className="pf-section-label">
                  Patient details
                </h2>
                {!isNew && (
                  <p className="text-base font-medium text-[var(--pf-fg-muted)]">
                    <span className="font-semibold text-[var(--pf-fg)]">
                      Registered:
                    </span>{" "}
                    {registeredDisplay}
                  </p>
                )}
              </div>

              {/* OP No | Date */}
              <div className="grid grid-cols-[1fr_1.2fr] gap-3">
                <Field
                  className="gap-1.5"
                  data-invalid={
                    Boolean(form.formState.errors.op_number || opConflict) ||
                    undefined
                  }
                >
                  <FieldLabel htmlFor="op-number" className="pf-label">
                    OP No{" "}
                    <span aria-hidden="true" className="pf-required">
                      Required
                    </span>
                  </FieldLabel>
                  <Input
                    id="op-number"
                    type="text"
                    required
                    aria-required="true"
                    inputMode="text"
                    autoComplete="off"
                    enterKeyHint="next"
                    autoFocus={isNew}
                    readOnly={!canEditOpNumber}
                    placeholder="2026-0418"
                    aria-invalid={
                      Boolean(form.formState.errors.op_number || opConflict) ||
                      undefined
                    }
                    aria-describedby={
                      form.formState.errors.op_number
                        ? "op-number-error"
                        : opConflict
                          ? "op-number-conflict"
                          : undefined
                    }
                    {...opField}
                    name="patient_op_number"
                  />
                  {form.formState.errors.op_number && (
                    <FieldError
                      id="op-number-error"
                      className="pf-error flex items-center gap-1"
                    >
                      <AlertCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{form.formState.errors.op_number.message}</span>
                    </FieldError>
                  )}
                  {opConflict && (
                    <p
                      id="op-number-conflict"
                      className="pf-error flex flex-wrap items-center gap-1 text-destructive"
                      role="alert"
                    >
                      <AlertCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Used by{" "}
                        <Link
                          to={`/patients/${opConflict.id}`}
                          className="font-bold underline"
                        >
                          {opConflict.full_name}
                        </Link>
                        {opConflict.archived ? " (archived)" : ""}.
                      </span>
                    </p>
                  )}
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="registration-date"
                    className="pf-label whitespace-nowrap"
                  >
                    Registration date
                  </FieldLabel>
                  <DateInputWithPicker
                    id="registration-date"
                    name="patient_registration_date"
                    value={registrationDate}
                    onChange={setRegistrationDate}
                  />
                </Field>
              </div>

              {/* Patient name */}
              <Field
                className="gap-1.5"
                data-invalid={
                  Boolean(form.formState.errors.full_name) || undefined
                }
              >
                <FieldLabel htmlFor="full-name" className="pf-label">
                  Patient name{" "}
                  <span aria-hidden="true" className="pf-required">
                    Required
                  </span>
                </FieldLabel>
                <Input
                  id="full-name"
                  required
                  aria-required="true"
                  type="text"
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder="Aarav Sharma"
                  aria-invalid={
                    Boolean(form.formState.errors.full_name) || undefined
                  }
                  aria-describedby={
                    form.formState.errors.full_name
                      ? "full-name-error"
                      : undefined
                  }
                  {...form.register("full_name")}
                  name="patient_full_name"
                />
                {form.formState.errors.full_name && (
                  <FieldError
                    id="full-name-error"
                    className="pf-error flex items-center gap-1"
                  >
                    <AlertCircle
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{form.formState.errors.full_name.message}</span>
                  </FieldError>
                )}
              </Field>

              {/* Age | Sex chips (label aligned) */}
              <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-3">
                <Field
                  className="gap-0"
                  data-invalid={
                    Boolean(form.formState.errors.age_years) || undefined
                  }
                >
                  <FieldLabel htmlFor="age-years" className="pf-label">
                    Age
                  </FieldLabel>
                  <Input
                    id="age-years"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    enterKeyHint="next"
                    placeholder="45"
                    className="tabular-nums"
                    aria-invalid={
                      Boolean(form.formState.errors.age_years) || undefined
                    }
                    aria-describedby={
                      form.formState.errors.age_years ? "age-error" : undefined
                    }
                    {...form.register("age_years")}
                    name="patient_age_years"
                  />
                  {form.formState.errors.age_years && (
                    <FieldError
                      id="age-error"
                      className="pf-error flex items-center gap-1"
                    >
                      <AlertCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{form.formState.errors.age_years.message}</span>
                    </FieldError>
                  )}
                </Field>

                <fieldset
                  id="sex-group"
                  className="flex min-w-0 flex-col gap-1.5"
                >
                  <legend className="pf-label">Sex</legend>
                  <RadioGroup
                    value={watchedSex ?? ""}
                    onValueChange={(value) =>
                      form.setValue("sex", value ?? "", { shouldDirty: true })
                    }
                    className="flex flex-wrap gap-1"
                  >
                    {SEX_OPTIONS.map((opt) => {
                      const selected = watchedSex === opt
                      return (
                        <label
                          key={opt}
                          className={cn(
                            "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-sm font-medium",
                            selected
                              ? "border-[#E5007D] bg-[#fff0f7] text-[#4B176B]"
                              : "border-[var(--pf-border)] bg-surface text-foreground hover:bg-muted",
                          )}
                        >
                          <RadioGroupItem id={`sex-${opt}`} value={opt} />
                          <span>{opt}</span>
                        </label>
                      )
                    })}
                  </RadioGroup>
                </fieldset>
              </div>
            </section>

            {/* SECTION: CONTACT */}
            <section
              aria-labelledby="contact-section-title"
              className="flex min-w-0 flex-col gap-3 lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:p-4"
            >
              <h2
                id="contact-section-title"
                className="pf-section-label border-b border-primary/25 pb-2"
              >
                Contact details
              </h2>

              {/* Phone | Second phone */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field
                  className="gap-1.5"
                  data-invalid={
                    Boolean(form.formState.errors.phone) || undefined
                  }
                >
                  <FieldLabel htmlFor="phone" className="pf-label">
                    Phone{" "}
                    <span aria-hidden="true" className="pf-required">
                      Required
                    </span>
                  </FieldLabel>
                  <Controller
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <InternationalPhoneInput
                        id="phone"
                        name="patient_phone"
                        value={field.value}
                        country={selectedPhoneCountry}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        onCountryChange={setPhoneCountry}
                        inputRef={field.ref}
                        required
                        invalid={Boolean(form.formState.errors.phone)}
                        describedBy={
                          form.formState.errors.phone
                            ? "phone-error"
                            : undefined
                        }
                      />
                    )}
                  />
                  {form.formState.errors.phone && (
                    <FieldError
                      id="phone-error"
                      className="pf-error flex items-center gap-1"
                    >
                      <AlertCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{form.formState.errors.phone.message}</span>
                    </FieldError>
                  )}
                </Field>

                <Field
                  className="gap-1.5"
                  data-invalid={
                    Boolean(form.formState.errors.phone_secondary) || undefined
                  }
                >
                  <FieldLabel htmlFor="phone-secondary" className="pf-label">
                    Second phone
                  </FieldLabel>
                  <Controller
                    control={form.control}
                    name="phone_secondary"
                    render={({ field }) => (
                      <InternationalPhoneInput
                        id="phone-secondary"
                        name="patient_phone_secondary"
                        value={field.value}
                        country={selectedSecondaryPhoneCountry}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        onCountryChange={setSecondaryPhoneCountry}
                        inputRef={field.ref}
                        invalid={Boolean(form.formState.errors.phone_secondary)}
                        describedBy={
                          form.formState.errors.phone_secondary
                            ? "phone-secondary-error"
                            : undefined
                        }
                      />
                    )}
                  />
                  {form.formState.errors.phone_secondary && (
                    <FieldError
                      id="phone-secondary-error"
                      className="pf-error flex items-center gap-1"
                    >
                      <AlertCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {form.formState.errors.phone_secondary.message}
                      </span>
                    </FieldError>
                  )}
                </Field>
              </div>

              {/* Email */}
              <Field
                className="gap-1.5"
                data-invalid={Boolean(form.formState.errors.email) || undefined}
              >
                <FieldLabel htmlFor="email" className="pf-label">
                  Email
                </FieldLabel>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  autoCapitalize="off"
                  enterKeyHint="next"
                  placeholder="patient@example.com"
                  aria-invalid={
                    Boolean(form.formState.errors.email) || undefined
                  }
                  aria-describedby={
                    form.formState.errors.email ? "email-error" : undefined
                  }
                  {...form.register("email")}
                  name="patient_email"
                />
                {form.formState.errors.email && (
                  <FieldError
                    id="email-error"
                    className="pf-error flex items-center gap-1"
                  >
                    <AlertCircle
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{form.formState.errors.email.message}</span>
                  </FieldError>
                )}
              </Field>

              {/* Address (3 rows, fixed height with internal scroll) */}
              <Field className="gap-1.5">
                <FieldLabel htmlFor="address" className="pf-label">
                  Address
                </FieldLabel>
                <Textarea
                  id="address"
                  rows={3}
                  autoComplete="off"
                  placeholder="12 MG Road, Hyderabad"
                  className="h-16 min-h-16 resize-none overflow-y-auto"
                  {...form.register("address")}
                  name="patient_address"
                />
              </Field>
            </section>

            {/* SECTION: MEDICAL */}
            <section
              aria-labelledby="medical-section-title"
              className="flex min-w-0 flex-col gap-3 lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:p-4"
            >
              <h2
                id="medical-section-title"
                className="pf-section-label border-b border-primary/25 pb-2"
              >
                Medical information
              </h2>

              <Field className="gap-1.5">
                <FieldLabel htmlFor="medical-alerts" className="pf-label">
                  Medical alerts
                </FieldLabel>
                <Textarea
                  id="medical-alerts"
                  rows={2}
                  autoComplete="off"
                  placeholder="Allergies, current medicines, or conditions affecting treatment"
                  className="h-16 min-h-16 resize-y overflow-y-auto"
                  {...form.register("medical_alerts")}
                  name="patient_medical_alerts"
                />
              </Field>

              <Field className="gap-1.5">
                <FieldLabel id="blood-group-label" className="pf-label">
                  Blood group
                </FieldLabel>
                <Select
                  value={watchedBloodGroup || undefined}
                  onValueChange={(value) =>
                    form.setValue("blood_group", value, { shouldDirty: true })
                  }
                >
                  <SelectTrigger
                    id="blood-group"
                    aria-labelledby="blood-group-label"
                    className="h-11 min-h-[44px] w-full bg-surface text-base"
                  >
                    <SelectValue placeholder="Select blood group" />
                  </SelectTrigger>
                  <SelectContent>
                    {BLOOD_GROUPS.map((group) => (
                      <SelectItem
                        key={group}
                        value={group}
                        className="text-base"
                      >
                        {group}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field className="gap-1.5">
                <FieldLabel htmlFor="additional-notes" className="pf-label">
                  General notes
                </FieldLabel>
                <Textarea
                  id="additional-notes"
                  rows={3}
                  autoComplete="off"
                  placeholder="Relevant background or follow-up reminders"
                  className="h-16 min-h-16 resize-y overflow-y-auto"
                  {...form.register("general_notes")}
                  name="patient_notes"
                />
              </Field>
            </section>
          </div>

          {/* Treatment and clinical files */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-5 lg:col-start-8 lg:row-start-1">
            <TreatmentDoneSection
              resetKey={treatmentResetKey}
              onDraftChange={updateTreatmentDraft}
            />
            <div className="flex min-w-0 flex-col">
              <PhotosDocumentsSection
                patientId={id}
                isNew={isNew}
                visits={visits}
                savedFiles={savedFiles}
                stagedFiles={stagedFiles}
                setStagedFiles={setStagedFiles}
                canDeleteSavedFile={canDeletePatientFile}
                onDeleteSavedFile={deleteSavedPatientFile}
                onUploadStagedFiles={uploadStagedBatch}
              />
            </div>
          </div>
        </div>

        {/* Fixed footer inside shell on desktop, sticky on fallback/mobile */}
        <div
          style={
            keyboardOffset > 0 ? { bottom: `${keyboardOffset}px` } : undefined
          }
          className="sticky bottom-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-4 lg:py-3"
        >
          <div className="min-w-0">
            {lastSavedText && (
              <p
                className="flex items-center gap-1.5 text-base font-semibold text-[var(--color-success)]"
                role="status"
              >
                <Check className="size-4" aria-hidden="true" />
                <span>{lastSavedText}</span>
              </p>
            )}
          </div>

          <div className="ml-auto flex items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              className="h-11 min-h-[44px] px-5 text-base font-semibold"
              onClick={() => {
                if (hasUnsavedChanges) {
                  setCancelConfirmOpen(true)
                  return
                }
                navigate("/patients")
              }}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              variant="primary"
              disabled={saving}
              className="h-11 min-h-[44px] gap-2 px-6 text-base font-semibold"
            >
              {saving && <Spinner aria-hidden="true" />}
              <span>
                {saving ? "Saving..." : isNew ? "Save patient" : "Save changes"}
              </span>
            </Button>
          </div>
        </div>
      </form>

      {/* Unsaved changes confirm on Cancel */}
      <ConfirmDialog
        open={cancelConfirmOpen}
        onOpenChange={setCancelConfirmOpen}
        title="Leave without saving?"
        description="You have changes that are not saved. Leave without saving?"
        cancelLabel="Stay on page"
        confirmLabel="Leave"
        tone="danger"
        onConfirm={() => {
          allowLeaveRef.current = true
          setCancelConfirmOpen(false)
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
        open={archiveConfirmOpen}
        onOpenChange={setArchiveConfirmOpen}
        title="Archive patient?"
        description={`This hides ${form.getValues("full_name")} from active search. OP No remains reserved.`}
        cancelLabel="Keep patient"
        confirmLabel="Archive patient"
        tone="danger"
        onConfirm={handleArchivePatient}
      />
    </div>
  )
}
