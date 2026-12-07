import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlertCircle,
  Check,
  MoreVertical,
  Search,
  WifiOff,
} from "lucide-react"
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
  DashboardButton,
  DashboardConfirmDialog,
  DashboardMenu,
  DashboardMenuContent,
  DashboardMenuItem,
  DashboardMenuTrigger,
} from "@/components/block/dashboard-shell"
import { usePatientSearch, useShellHeader } from "@/components/layout/ShellLayout"
import {
  PhotosDocumentsSection,
  type SavedPatientFile,
  type StagedPatientFile,
} from "@/components/patient/PhotosDocumentsSection"
import {
  TreatmentDoneSection,
  type TreatmentDraft,
} from "@/components/patient/TreatmentDoneSection"
import { DateInputWithPicker } from "@/components/patient/DateInputWithPicker"
import { InternationalPhoneInput } from "@/components/patient/InternationalPhoneInput"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { isValidPhoneNumber } from "libphonenumber-js/min"
import { BLOOD_GROUPS, SEX_OPTIONS } from "@/lib/clinic"
import {
  formatDateIN,
  getTodayInKolkata,
  isoToKolkataParts,
  kolkataDateTimeToIso,
} from "@/lib/date"
import { supabase } from "@/lib/supabase"
import { notifyError, notifySuccess } from "@/lib/toast"
import {
  DEFAULT_PHONE_COUNTRY,
  getPhoneForForm,
  getCountryForPhone,
} from "@/lib/phone"
import { cn } from "@/lib/utils"

const patientSchema = z.object({
  op_number: z
    .string()
    .trim()
    .min(1, "Enter OP number, e.g. 2026-0418."),
  full_name: z.string().trim().min(1, "Enter patient name."),
  age_years: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 0 && Number(v) <= 125),
      "Enter age between 0 and 125."
    ),
  sex: z.string().optional(),
  phone: z
    .string()
    .min(1, "Enter a phone number.")
    .refine(
      (value) => isValidPhoneNumber(value),
      "Check the country code and phone number."
    ),
  phone_secondary: z
    .string()
    .refine(
      (v) => v === "" || isValidPhoneNumber(v),
      "Check the country code and phone number."
    ),
  email: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
      "Enter a valid email address."
    ),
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

function formatTimeNowKolkata(): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date())
}

export function PatientFormPage() {
  const { id } = useParams<{ id: string }>()
  const isNew = !id
  const navigate = useNavigate()
  const location = useLocation()

  const errorSummaryRef = React.useRef<HTMLDivElement>(null)
  const allowLeaveRef = React.useRef(false)

  const [isOnline, setIsOnline] = React.useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  )
  const [keyboardOffset, setKeyboardOffset] = React.useState(0)

  const [loading, setLoading] = React.useState(!isNew)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [lastSavedText, setLastSavedText] = React.useState<string | null>(null)
  const [saveErrorBanner, setSaveErrorBanner] = React.useState<string | null>(
    null
  )
  const [registrationDate, setRegistrationDate] = React.useState(getTodayInKolkata)
  const [phoneCountry, setPhoneCountry] = React.useState(DEFAULT_PHONE_COUNTRY)
  const [secondaryPhoneCountry, setSecondaryPhoneCountry] = React.useState(
    DEFAULT_PHONE_COUNTRY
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
  const [visits, setVisits] = React.useState<Array<{ id: string; visited_at: string }>>([])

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
  const watchedFullName = useWatch({ control: form.control, name: "full_name" })?.trim()
  const watchedSex = useWatch({ control: form.control, name: "sex" })
  const watchedBloodGroup = useWatch({ control: form.control, name: "blood_group" })
  const watchedPhone = useWatch({ control: form.control, name: "phone" })
  const watchedPhoneSecondary = useWatch({ control: form.control, name: "phone_secondary" })
  const selectedPhoneCountry = getCountryForPhone(
    watchedPhone ?? "",
    phoneCountry
  )
  const selectedSecondaryPhoneCountry = getCountryForPhone(
    watchedPhoneSecondary ?? "",
    secondaryPhoneCountry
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
    const q = state?.prefillQuery?.trim()
    if (!q) return
    if (/^\+?\d[\d\s\-]{5,}$/.test(q)) {
      const phone = getPhoneForForm(q)
      form.setValue("phone", phone)
    } else if (/^[A-Za-z0-9\-/]*\d+[A-Za-z0-9\-/]*$/.test(q)) {
      form.setValue("op_number", q)
    } else {
      form.setValue("full_name", q)
    }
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
      currentLocation.pathname !== nextLocation.pathname
  )

  const loadPatient = React.useCallback(async () => {
    if (isNew || !id || !supabase) return
    setLoading(true)
    setLoadError(null)
    try {
      const [patientRes, filesRes, visitsRes] = await Promise.all([
        supabase
          .from("patients")
          .select(
            "id, op_number, full_name, age_years, sex, phone, phone_secondary, email, address, blood_group, medical_alerts, general_notes, created_at"
          )
          .eq("id", id)
          .single(),
        supabase
          .from("patient_files")
          .select(
            "id, category, original_file_name, storage_path, mime_type, file_size, description, visit_id"
          )
          .eq("patient_id", id)
          .order("created_at", { ascending: false }),
        supabase
          .from("visits")
          .select("id, visited_at")
          .eq("patient_id", id)
          .order("visited_at", { ascending: false }),
      ])

      if (patientRes.error || !patientRes.data) {
        setLoadError(patientRes.error?.message ?? "Patient not found.")
        return
      }

      const p = patientRes.data
      const phone = getPhoneForForm(p.phone)
      const phoneSecondary = getPhoneForForm(p.phone_secondary)
      setVisits(visitsRes.data ?? [])
      setRegistrationDate(isoToKolkataParts(p.created_at).date)
      setPhoneCountry(getCountryForPhone(phone, DEFAULT_PHONE_COUNTRY))
      setSecondaryPhoneCountry(
        getCountryForPhone(phoneSecondary, DEFAULT_PHONE_COUNTRY)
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

      const rawFiles = (filesRes.data ?? []) as SavedPatientFile[]
      if (rawFiles.length > 0) {
        const paths = rawFiles.map((f) => f.storage_path)
        const { data: signed } = await supabase.storage
          .from("patient-files")
          .createSignedUrls(paths, 3600)

        setSavedFiles(
          rawFiles.map((f, idx) => ({
            ...f,
            thumbnailUrl: signed?.[idx]?.signedUrl ?? undefined,
          }))
        )
      } else {
        setSavedFiles([])
      }
    } catch {
      setLoadError("Unable to load patient record.")
    } finally {
      setLoading(false)
    }
  }, [id, isNew, form, setRegistrationDate, setPhoneCountry, setSecondaryPhoneCountry])

  React.useEffect(() => {
    loadPatient()
  }, [loadPatient])

  const checkOpUniqueness = async (opVal: string): Promise<boolean> => {
    if (!supabase) return true
    const trimmed = opVal.trim()
    if (!trimmed) {
      setOpConflict(null)
      return true
    }
    let query = supabase
      .from("patients")
      .select("id, full_name, archived_at")
      .ilike("op_number", trimmed)
      .limit(1)
    if (id) {
      query = query.neq("id", id)
    }
    const { data } = await query
    const match = (data ?? [])[0] as
      | { id: string; full_name: string; archived_at: string | null }
      | undefined
    if (match) {
      setOpConflict({
        id: match.id,
        full_name: match.full_name,
        archived: Boolean(match.archived_at),
      })
      return false
    }
    setOpConflict(null)
    return true
  }

  const uploadSingleFile = React.useCallback(async (
    patientId: string,
    blob: Blob,
    ext: string,
    mimeType: string,
    originalName: string,
    category: string,
    description: string,
    visitId: string
  ): Promise<void> => {
    if (!supabase) throw new Error("Database not connected")
    const storagePath = `${patientId}/${crypto.randomUUID()}.${ext}`
    const { error: uploadErr } = await supabase.storage
      .from("patient-files")
      .upload(storagePath, blob, { contentType: mimeType, upsert: false })
    if (uploadErr) throw uploadErr

    const { error: dbErr } = await supabase.from("patient_files").insert({
      patient_id: patientId,
      category,
      storage_path: storagePath,
      original_file_name: originalName,
      mime_type: mimeType,
      file_size: blob.size,
      description: description.trim() || null,
      visit_id: visitId || null,
    })
    if (dbErr) {
      await supabase.storage.from("patient-files").remove([storagePath])
      throw dbErr
    }
  }, [])

  const deleteFileRecord = React.useCallback(async (
    fileRow: SavedPatientFile
  ): Promise<boolean> => {
    if (!supabase) return false
    const { error: storageErr } = await supabase.storage
      .from("patient-files")
      .remove([fileRow.storage_path])
    if (storageErr) {
      notifyError(
        `Could not delete ${fileRow.original_file_name}: ${storageErr.message}`
      )
      return false
    }
    const { error: dbErr } = await supabase
      .from("patient_files")
      .delete()
      .eq("id", fileRow.id)
    if (dbErr) {
      notifyError(
        `Could not remove record for ${fileRow.original_file_name}: ${dbErr.message}`
      )
      return false
    }
    return true
  }, [])

  const uploadStagedBatch = React.useCallback(async (
    targetPatientId: string,
    items: StagedPatientFile[]
  ): Promise<{ succeeded: number; failed: number }> => {
    const queue = items.filter((i) => i.status !== "uploaded")
    if (queue.length === 0) return { succeeded: 0, failed: 0 }

    let succeeded = 0
    let failed = 0
    let cursor = 0
    const CONCURRENCY = 3

    const worker = async () => {
      while (cursor < queue.length) {
        const idx = cursor++
        const item = queue[idx]
        if (!item) continue

        setStagedFiles((prev) =>
          prev.map((f) =>
            f.localId === item.localId
              ? { ...f, status: "uploading", progress: 25, error: undefined }
              : f
          )
        )

        try {
          const blob = item.processedBlob ?? item.file
          const ext = item.processedExt ?? "jpg"
          const mime = item.processedMime ?? item.file.type ?? "image/jpeg"

          setStagedFiles((prev) =>
            prev.map((f) =>
              f.localId === item.localId ? { ...f, progress: 65 } : f
            )
          )

          await uploadSingleFile(
            targetPatientId,
            blob,
            ext,
            mime,
            item.file.name,
            item.category,
            item.description,
            item.visitId
          )

          succeeded++
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
          setStagedFiles((prev) =>
            prev.filter((f) => f.localId !== item.localId)
          )
        } catch (err) {
          failed++
          const msg =
            err instanceof Error
              ? err.message
              : "Upload failed. Check your connection and try again."
          setStagedFiles((prev) =>
            prev.map((f) =>
              f.localId === item.localId
                ? { ...f, status: "failed", progress: 0, error: msg }
                : f
            )
          )
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
    )

    if (succeeded > 0) {
      await loadPatient()
    }

    return { succeeded, failed }
  }, [loadPatient, setStagedFiles, uploadSingleFile])

  const deleteSavedPatientFile = React.useCallback(async (file: SavedPatientFile) => {
    const ok = await deleteFileRecord(file)
    if (ok) setSavedFiles((prev) => prev.filter((item) => item.id !== file.id))
    return ok
  }, [deleteFileRecord])

  const onSubmit = async (values: PatientFormValues) => {
    if (!supabase) return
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
      const isUnique = await checkOpUniqueness(values.op_number)
      if (!isUnique) {
        setSaving(false)
        window.requestAnimationFrame(() => errorSummaryRef.current?.focus())
        return
      }

      const payload = {
        created_at: kolkataDateTimeToIso(registrationDate, "00:00"),
        op_number: values.op_number.trim(),
        full_name: values.full_name.trim(),
        age_years:
          values.age_years.trim() === "" ? null : Number(values.age_years),
        sex: values.sex || null,
        phone: values.phone,
        phone_secondary: values.phone_secondary || null,
        email: values.email.trim() || null,
        address: values.address?.trim() || null,
        blood_group: values.blood_group || null,
        medical_alerts: values.medical_alerts?.trim() || null,
        general_notes: values.general_notes?.trim() || null,
      }

      let patientId = id
      if (isNew) {
        const { data, error } = await supabase
          .from("patients")
          .insert(payload)
          .select("id")
          .single()
        if (error || !data) {
          const msg =
            error?.message ??
            "Could not save. Check your internet connection and try again."
          setSaveErrorBanner(msg)
          notifyError(msg)
          return
        }
        patientId = data.id
      } else {
        const { error } = await supabase
          .from("patients")
          .update(payload)
          .eq("id", id)
        if (error) {
          setSaveErrorBanner(error.message)
          notifyError(error.message)
          return
        }
      }

      const treatmentDraft = treatmentDraftRef.current
      if (patientId && treatmentDraft.selected.length > 0) {
        const rows = treatmentDraft.selected.map((t) => ({
          patient_id: patientId!,
          treatment_type: t,
          description: t === "Other" ? treatmentDraft.otherDescription.trim() || null : null,
          status: "completed",
          treatment_date: treatmentDraft.date || getTodayInKolkata(),
        }))
        const { error: trErr } = await supabase.from("treatments").insert(rows)
        if (trErr) {
          notifyError(`Patient saved, but treatments failed: ${trErr.message}`)
        } else {
          const emptyTreatmentDraft = {
            selected: [],
            otherDescription: "",
            date: getTodayInKolkata(),
          }
          treatmentDraftRef.current = emptyTreatmentDraft
          hasTreatmentDraftRef.current = false
          setHasTreatmentDraft(false)
          setTreatmentResetKey((key) => key + 1)
        }
      }

      let uploadFailedCount = 0
      if (patientId && stagedFiles.length > 0) {
        const res = await uploadStagedBatch(patientId, stagedFiles)
        uploadFailedCount = res.failed
      }

      if (uploadFailedCount > 0) {
        allowLeaveRef.current = true
        notifyError(
          `Patient saved, but ${uploadFailedCount} ${uploadFailedCount === 1 ? "file" : "files"} could not upload. Click Try again below.`
        )
        if (isNew && patientId) {
          navigate(`/patients/${patientId}`, { replace: true })
        }
        return
      }

      setLastSavedText(`Saved ${formatTimeNowKolkata()}`)
      notifySuccess("Patient saved")
      form.reset(values)

      if (isNew && patientId) {
        allowLeaveRef.current = true
        navigate(`/patients/${patientId}`, { replace: true })
      } else {
        await loadPatient()
      }
    } catch {
      const msg =
        "Could not save. Check your internet connection and try again."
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
    if (!supabase || !id) return
    const { error } = await supabase
      .from("patients")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", id)
    if (error) {
      notifyError(error.message)
      return
    }
    allowLeaveRef.current = true
    notifySuccess("Patient archived")
    navigate("/patients")
  }

  const openPatientSearch = usePatientSearch()
  const shellHeaderConfig = React.useMemo(() => ({
    title: isNew ? "New Patient" : watchedFullName || "Patient",
    headerActions: (
      <div className="flex items-center gap-3">
        {/* Letterhead in headerActions (hidden below lg, adds 0 extra vertical space) */}
        <div className="hidden lg:flex items-center gap-2 text-right">
          <img
            src="/brand%20assets/logo-no-bg.webp"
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

        <DashboardButton
          type="button"
          variant="secondary"
          className="h-11 min-h-[44px] gap-2 px-3 text-base font-semibold"
          onClick={() => openPatientSearch?.()}
        >
          <Search className="size-4" aria-hidden="true" />
          <span>Find patient</span>
        </DashboardButton>

        {!isNew && (
          <DashboardMenu>
            <DashboardMenuTrigger asChild>
              <DashboardButton
                variant="secondary"
                className="h-11 min-h-[44px] gap-1 px-3 text-base"
                aria-label="More actions"
              >
                <MoreVertical className="size-4" aria-hidden="true" />
                <span>More</span>
              </DashboardButton>
            </DashboardMenuTrigger>
            <DashboardMenuContent align="end">
              <DashboardMenuItem
                onSelect={() => setArchiveConfirmOpen(true)}
                className="min-h-[44px] text-base text-(--obsidian-dashboard-shell-danger) data-[highlighted]:text-(--obsidian-dashboard-shell-danger)"
              >
                Archive patient
              </DashboardMenuItem>
            </DashboardMenuContent>
          </DashboardMenu>
        )}
      </div>
    ),
  }), [isNew, watchedFullName, openPatientSearch, setArchiveConfirmOpen])
  useShellHeader(shellHeaderConfig)

  if (loading) {
    return (
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <AlertCircle className="size-5" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-base">
            <span>{loadError}</span>
            <DashboardButton
              variant="secondary"
              className="h-11 min-h-[44px] px-4 text-base"
              onClick={loadPatient}
            >
              Try again
            </DashboardButton>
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
    <div className="patient-form-scope flex flex-col lg:h-full lg:min-h-0">
      {/* Compact top alerts (offline / error summary / save error) */}
      {(!isOnline || formErrorsList.length > 0 || saveErrorBanner) && (
        <div className="shrink-0 flex flex-col gap-2 px-6 pt-4">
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
        onSubmit={form.handleSubmit(onSubmit, onInvalidSubmit)}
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
        className="flex flex-col lg:min-h-0 lg:flex-1"
      >
        {/* Patient details lead; treatments and clinical files share the secondary column. */}
        <div className="grid grid-cols-1 gap-3 p-3 lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:gap-x-3 lg:gap-y-3 lg:p-3">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7 lg:col-start-1 lg:row-start-1 lg:gap-3">
          {/* COLUMN 1: PATIENT */}
          <section aria-labelledby="patient-section-title" className="flex min-w-0 flex-col gap-2 lg:self-start lg:rounded-xl lg:border lg:border-border lg:bg-surface lg:p-3 lg:shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-primary/25 pb-2">
              <h2 id="patient-section-title" className="pf-section-label">Patient details</h2>
              {!isNew && (
                <p className="text-base font-medium text-[var(--pf-fg-muted)]">
                  <span className="font-semibold text-[var(--pf-fg)]">Registered:</span> {registeredDisplay}
                </p>
              )}
            </div>

            {/* OP No | Date */}
              <div className="grid grid-cols-[1fr_1.2fr] gap-2">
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
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{form.formState.errors.op_number.message}</span>
                  </FieldError>
                )}
                {opConflict && (
                  <p
                    id="op-number-conflict"
                    className="pf-error flex flex-wrap items-center gap-1 text-destructive"
                    role="alert"
                  >
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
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
                <FieldLabel htmlFor="registration-date" className="pf-label whitespace-nowrap">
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
                  form.formState.errors.full_name ? "full-name-error" : undefined
                }
                {...form.register("full_name")}
                name="patient_full_name"
              />
              {form.formState.errors.full_name && (
                <FieldError
                  id="full-name-error"
                  className="pf-error flex items-center gap-1"
                >
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>{form.formState.errors.full_name.message}</span>
                </FieldError>
              )}
            </Field>

            {/* Age | Sex chips (label aligned) */}
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-2">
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
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{form.formState.errors.age_years.message}</span>
                  </FieldError>
                )}
              </Field>

              <fieldset id="sex-group" className="flex min-w-0 flex-col gap-1.5">
                <legend className="pf-label">Sex</legend>
                <RadioGroup value={watchedSex ?? ""} onValueChange={(value) => form.setValue("sex", value ?? "", { shouldDirty: true })} className="flex flex-nowrap gap-1">
                  {SEX_OPTIONS.map((opt) => {
                    const selected = watchedSex === opt
                    return <label key={opt} className={cn("inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-sm font-medium", selected ? "border-[#E5007D] bg-[#fff0f7] text-[#4B176B]" : "border-[var(--pf-border)] bg-surface text-foreground hover:bg-muted")}><RadioGroupItem id={`sex-${opt}`} value={opt} /><span>{opt}</span></label>
                  })}
                </RadioGroup>
              </fieldset>
            </div>

            <Field className="gap-1.5">
              <FieldLabel id="blood-group-label" className="pf-label">Blood group</FieldLabel>
              <Select value={watchedBloodGroup || undefined} onValueChange={(value) => form.setValue("blood_group", value, { shouldDirty: true })}>
                <SelectTrigger id="blood-group" aria-labelledby="blood-group-label" className="h-11 min-h-[44px] w-full bg-surface text-base">
                  <SelectValue placeholder="Select blood group" />
                </SelectTrigger>
                <SelectContent>
                  {BLOOD_GROUPS.map((group) => <SelectItem key={group} value={group} className="text-base">{group}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>

          </section>

          {/* COLUMN 2: CONTACT */}
          <section aria-labelledby="contact-section-title" className="flex min-w-0 flex-col gap-2 lg:self-start lg:rounded-xl lg:border lg:border-border lg:bg-surface lg:p-3 lg:shadow-xs">
            <h2 id="contact-section-title" className="pf-section-label border-b border-primary/25 pb-2">Contact details</h2>

            {/* Phone | Second phone */}
            <div className="grid grid-cols-2 gap-2">
              <Field
                className="gap-1.5"
                data-invalid={Boolean(form.formState.errors.phone) || undefined}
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
                        form.formState.errors.phone ? "phone-error" : undefined
                      }
                    />
                  )}
                />
                {form.formState.errors.phone && (
                  <FieldError
                    id="phone-error"
                    className="pf-error flex items-center gap-1"
                  >
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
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
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{form.formState.errors.phone_secondary.message}</span>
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
                aria-invalid={Boolean(form.formState.errors.email) || undefined}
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
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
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

            <h3 className="pf-subsection-label">Medical information</h3>
            <Field className="gap-1.5">
              <FieldLabel htmlFor="medical-alerts" className="pf-label">Medical alerts</FieldLabel>
              <Textarea id="medical-alerts" rows={2} autoComplete="off" placeholder="Allergies, current medicines, or conditions affecting treatment" className="h-16 min-h-16 resize-y overflow-y-auto" {...form.register("medical_alerts")} name="patient_medical_alerts" />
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
          className="sticky bottom-0 z-20 shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgb(39_45_53/0.06)] lg:static lg:px-6 lg:py-3 lg:shadow-none"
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
            <DashboardButton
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
            </DashboardButton>

            <DashboardButton
              type="submit"
              variant="primary"
              disabled={saving}
              className="h-11 min-h-[44px] gap-2 px-6 text-base font-semibold"
            >
              {saving && <Spinner aria-hidden="true" />}
              <span>{saving ? "Saving..." : isNew ? "Save patient" : "Save changes"}</span>
            </DashboardButton>
          </div>
        </div>
      </form>

      {/* Unsaved changes confirm on Cancel */}
      <DashboardConfirmDialog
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
      <DashboardConfirmDialog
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
      <DashboardConfirmDialog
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
