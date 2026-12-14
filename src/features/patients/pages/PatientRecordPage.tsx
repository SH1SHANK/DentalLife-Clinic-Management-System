import * as React from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarPlus,
  ClipboardList,
  Download,
  Ellipsis,
  FolderOpen,
  History,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Stethoscope,
} from "lucide-react"
import { useAuth, hasCapability } from "@/features/auth"
import {
  AppointmentDialog,
  AppointmentResolveDialog,
  listAppointmentsForPatient,
  transitionAppointmentStatus,
  type AppointmentStatus,
  type NormalizedAppointment,
} from "@/features/appointments"
import { ClinicalVisitDialog } from "@/features/clinical-records"
import {
  loadPatientAmendments,
  loadPatientVisitRecords,
  visitsKeys,
  visitsPolicy,
  type VisitRecord,
  type VisitRevision,
} from "@/features/clinical-records"
import {
  FilePreviewDialog,
  SavedPatientFileRow,
  buildPreviewItems,
  downloadAllPatientFiles,
  loadPatientFiles,
  previewIndexForSaved,
} from "@/features/patient-files"
import { listPatientTreatments, listTreatmentSessions, type TreatmentSessionRow } from "@/features/treatments"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { formatDateIN, formatKolkataDateTime, getTodayInKolkata } from "@/shared/lib/date"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { ConfirmDialog } from "@/shared/ui/composites/confirm-dialog"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/composites"
import { useShellHeader } from "@/shared/ui/shell"
import { recordRecentPatient } from "../api/patient-search"
import { loadPatient, setPatientArchived, type PatientRow } from "../api/patients"
import { patientsKeys, patientRecordPolicy } from "../api/query-keys"
import { patientAgeLabel } from "../model/demographics"

function Section({
  title,
  count,
  children,
  id,
  action,
}: {
  title: string
  count?: number
  children: React.ReactNode
  id?: string
  action?: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="flex items-baseline gap-2 border-b border-border pb-2">
        <h2 className="font-heading text-base font-semibold tracking-[-0.015em]">
          {title}
        </h2>
        {count !== undefined && (
          <span className="text-sm text-text-muted tabular-nums">{count}</span>
        )}
        {action && <div className="ml-auto self-center">{action}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Figure({
  label,
  value,
  sub,
  lead = false,
}: {
  label: string
  value: string
  sub?: string
  lead?: boolean
}) {
  return (
    <div className="min-w-0 px-4 py-3 first:pl-0 max-lg:odd:pl-0 max-lg:[&:nth-child(3)]:pl-0">
      <p className="text-xs font-medium tracking-[0.14em] text-text-muted uppercase">{label}</p>
      <p
        className={`mt-1 truncate font-heading font-semibold tracking-[-0.015em] tabular-nums ${
          lead ? "text-2xl leading-7" : "text-lg leading-6"
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 truncate text-sm text-text-muted">{sub}</p>}
    </div>
  )
}

function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: React.ReactNode
  title: string
  hint: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border-strong/70 px-4 py-5 text-center">
      <span className="text-outline">{icon}</span>
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-sm text-text-muted">{hint}</p>
      {action}
    </div>
  )
}

function DetailRow({
  label,
  value,
  href,
}: {
  label: string
  value: string | null | undefined
  href?: string
}) {
  if (!value) return null
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-b-0">
      <dt className="shrink-0 text-sm text-text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right text-sm font-medium">
        {href ? (
          <a href={href} className="underline-offset-4 hover:text-primary-hover hover:underline">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  )
}

function VisitEntry({
  visit,
  amendments,
}: {
  visit: VisitRecord
  amendments: VisitRevision[]
}) {
  const headline = visit.diagnosis || visit.chief_complaint || "Clinical visit"
  const fields: [string, string | null][] = [
    ["Chief complaint", visit.chief_complaint],
    ["Clinical findings", visit.clinical_findings],
    ["Diagnosis", visit.diagnosis],
    ["Procedures performed", visit.procedures_performed],
    ["Clinical notes", visit.clinical_notes],
    ["Consent", visit.consent_details],
  ]
  const visible = fields.filter(
    ([label, value]) => value && !(label === "Diagnosis" && value === headline),
  )
  return (
    <li className="relative pb-8 pl-8 last:pb-0">
      <span
        aria-hidden="true"
        className={`absolute top-1.5 -left-[7px] size-[13px] rounded-full ring-2 ring-surface ${
          visit.amended_at ? "bg-warning" : "bg-primary"
        }`}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-heading text-base font-semibold tracking-[-0.015em]">{headline}</h3>
        {visit.finalized_at && <Badge variant="completed">Finalized</Badge>}
        {visit.amended_at && <Badge variant="checked-in">Amended</Badge>}
      </div>
      <p className="mt-0.5 text-sm text-text-muted tabular-nums">
        {formatKolkataDateTime(visit.visited_at)}
      </p>
      {visible.length > 0 && (
        <dl className="mt-3 grid gap-x-6 gap-y-2.5 rounded-lg border border-border-subtle bg-surface px-4 py-3 shadow-elev-1 sm:grid-cols-2">
          {visible.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-text-muted">{label}</dt>
              <dd className="mt-0.5 text-sm whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {amendments.length > 0 && (
        <div className="mt-3 space-y-2">
          {[...amendments].reverse().map((amendment) => (
            <blockquote
              key={amendment.id}
              className="border-l-2 border-warning bg-warning-soft/60 py-2 pr-3 pl-3"
            >
              <p className="text-sm font-medium">
                Amendment {amendment.revision_number} ·{" "}
                <span className="font-normal text-text-muted tabular-nums">
                  {formatKolkataDateTime(amendment.amended_at)}
                </span>
              </p>
              <p className="mt-0.5 text-sm whitespace-pre-wrap">{amendment.amendment_reason}</p>
              {(amendment.previous_data.diagnosis || amendment.previous_data.chief_complaint) && (
                <p className="mt-1 text-xs text-text-muted">
                  Previously:{" "}
                  {[amendment.previous_data.chief_complaint, amendment.previous_data.diagnosis]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </blockquote>
          ))}
        </div>
      )}
    </li>
  )
}

/**
 * Read-oriented patient record (Phase 12.3, redesigned 13.x): identity
 * masthead with a ranked-figures glance strip, next-appointment band,
 * visit timeline with amendment history, treatments, and a sticky
 * details/files rail. Editing stays in the form at /patients/:id/edit.
 */
export function PatientRecordPage() {
  const { id } = useParams()
  const { state: authState } = useAuth()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [bookOpen, setBookOpen] = React.useState(false)
  const [visitOpen, setVisitOpen] = React.useState(false)
  const [visitAppointment, setVisitAppointment] =
    React.useState<NormalizedAppointment | null>(null)
  const [resolveAppt, setResolveAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [resolving, setResolving] = React.useState(false)
  const [editingAppt, setEditingAppt] =
    React.useState<NormalizedAppointment | null>(null)
  const [downloadingAll, setDownloadingAll] = React.useState(false)
  const [downloadAllProgress, setDownloadAllProgress] = React.useState<number | null>(null)
  const [archiveOpen, setArchiveOpen] = React.useState(false)
  const [archiving, setArchiving] = React.useState(false)
  const [previewIndex, setPreviewIndex] = React.useState<number | null>(null)

  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const canManage = authState.status === "ready" && hasCapability(authState.access.role, "patients.manage")
  const enabled = Boolean(id) && authState.status === "ready"
  const recordKey = patientsKeys.record(identity, id ?? "")

  const patientQuery = useQuery({
    queryKey: recordKey,
    queryFn: () => loadPatient(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const visitsQuery = useQuery({
    queryKey: visitsKeys.patient(identity, id ?? ""),
    queryFn: () => loadPatientVisitRecords(id as string),
    enabled,
    ...visitsPolicy,
  })
  const amendmentsQuery = useQuery({
    queryKey: [...recordKey, "amendments"],
    queryFn: () => loadPatientAmendments(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const appointmentsQuery = useQuery({
    queryKey: [...recordKey, "appointments"],
    queryFn: () => listAppointmentsForPatient(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const treatmentsQuery = useQuery({
    queryKey: [...recordKey, "treatments"],
    queryFn: () => listPatientTreatments(id as string),
    enabled,
    ...patientRecordPolicy,
  })
  const treatmentIds = (treatmentsQuery.data ?? []).map((t) => t.id)
  const sessionsQuery = useQuery({
    queryKey: [...recordKey, "treatment-sessions", treatmentIds.join(",")],
    queryFn: async () => {
      const entries = await Promise.all(
        treatmentIds.map(async (treatmentId) => {
          try {
            return [treatmentId, await listTreatmentSessions(treatmentId)] as const
          } catch {
            return [treatmentId, [] as TreatmentSessionRow[]] as const
          }
        }),
      )
      return new Map(entries)
    },
    enabled: enabled && treatmentIds.length > 0,
    ...patientRecordPolicy,
  })
  const filesQuery = useQuery({
    queryKey: [...recordKey, "files"],
    queryFn: () => loadPatientFiles(id as string),
    enabled,
    ...patientRecordPolicy,
  })

  const patient: PatientRow | undefined = patientQuery.data?.patient
  const registrationDate = patientQuery.data?.registrationDate
  const visits = visitsQuery.data ?? []
  const amendmentsByVisit = React.useMemo(() => {
    const map = new Map<string, VisitRevision[]>()
    for (const amendment of amendmentsQuery.data ?? []) {
      const list = map.get(amendment.visit_id) ?? []
      list.push(amendment)
      map.set(amendment.visit_id, list)
    }
    return map
  }, [amendmentsQuery.data])
  const appointments = appointmentsQuery.data ?? []
  const treatments = treatmentsQuery.data ?? []
  const savedFiles = filesQuery.data ?? []
  const previewItems = React.useMemo(() => buildPreviewItems(savedFiles, []), [savedFiles])
  const ageLabel = patient ? patientAgeLabel(patient, getTodayInKolkata()) : null
  const archived = Boolean(patient?.archived_at)

  const headerConfig = React.useMemo(
    () => ({
      title: patient?.full_name ?? "Patient record",
      breadcrumbs: [{ label: "Patients", href: "/patients" }],
    }),
    [patient?.full_name],
  )
  useShellHeader(headerConfig)

  // Session-scoped recent record for the Command Palette (in memory only).
  const recentUserId = authState.status === "ready" ? authState.userId : null
  React.useEffect(() => {
    if (patient && recentUserId) {
      recordRecentPatient(recentUserId, {
        id: patient.id,
        op_number: patient.op_number,
        full_name: patient.full_name,
        phone: patient.phone,
      })
    }
  }, [patient?.id, recentUserId]) // eslint-disable-line react-hooks/exhaustive-deps

  const now = React.useMemo(() => new Date().toISOString(), [])
  const upcoming = appointments.filter(
    (a) => a.status === "scheduled" && a.start_at >= now,
  )
  const nextAppointment = upcoming.length > 0 ? upcoming[upcoming.length - 1] : undefined
  const pastAppointments = appointments.filter((a) => a !== nextAppointment)
  const activeTreatments = treatments.filter((t) => t.status !== "completed").length
  const activeTreatment =
    treatments.find((t) => t.status === "in_progress") ??
    treatments.find((t) => t.status !== "completed")
  const sortedTreatments = [...treatments].sort(
    (a, b) => Number(a.status === "completed") - Number(b.status === "completed"),
  )

  // Earliest still-scheduled appointment from before today — offered in
  // the New visit dialog as an optional, explicit association only.
  const unresolvedPastAppointment =
    [...appointments]
      .filter((a) => a.status === "scheduled" && a.start_at < now)
      .sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null

  const handleResolveStatus = async (status: AppointmentStatus) => {
    if (!resolveAppt || resolving) return
    setResolving(true)
    try {
      const result = await transitionAppointmentStatus(resolveAppt, status)
      if (!result.ok) {
        notifyError(
          result.stale
            ? "Appointment changed elsewhere. Reload to see the latest details."
            : "Could not update this appointment.",
          result.stale ? undefined : { description: result.message },
        )
        void queryClient.invalidateQueries({
          queryKey: [...recordKey, "appointments"],
        })
        return
      }
      notifySuccess(
        status === "completed"
          ? "Appointment completed without a visit."
          : status === "no_show"
            ? "Appointment marked no-show."
            : "Appointment cancelled.",
      )
      setResolveAppt(null)
      void queryClient.invalidateQueries({
        queryKey: [...recordKey, "appointments"],
      })
    } catch {
      notifyError("Could not update this appointment. Check your connection and try again.")
    } finally {
      setResolving(false)
    }
  }

  const finalizedFiles = savedFiles.filter((f) => f.upload_status === "finalized")

  const handleDownloadAll = async () => {
    if (downloadingAll || finalizedFiles.length === 0) return
    setDownloadingAll(true)
    setDownloadAllProgress(0)
    try {
      await downloadAllPatientFiles(
        savedFiles,
        `${patient?.full_name ?? "Patient"} files`,
        setDownloadAllProgress,
      )
      notifySuccess("All files downloaded as a ZIP.")
    } catch {
      notifyError("Could not download all files. Try downloading them individually.")
    } finally {
      setDownloadingAll(false)
      setDownloadAllProgress(null)
    }
  }

  const handleArchiveToggle = async () => {
    if (!patient || archiving) return
    setArchiving(true)
    try {
      const outcome = await setPatientArchived({
        patientId: patient.id,
        expectedRevision: patient.revision,
        archived: !archived,
      })
      if (outcome.outcome === "ok") {
        notifySuccess(archived ? "Patient restored." : "Patient archived.")
        setArchiveOpen(false)
        void queryClient.invalidateQueries({ queryKey: recordKey })
      } else if (outcome.outcome === "conflict") {
        notifyError("This record changed elsewhere. Reload to see the latest version.")
        void queryClient.invalidateQueries({ queryKey: recordKey })
      } else {
        notifyError("Could not update the patient. Try again.")
      }
    } catch {
      notifyError("Could not update the patient. Check your connection and try again.")
    } finally {
      setArchiving(false)
    }
  }

  const openVisit = React.useCallback(
    (appointment: NormalizedAppointment | null = null) => {
      if (!patient || archived) return
      setVisitAppointment(appointment)
      setVisitOpen(true)
    },
    [patient, archived],
  )

  // New-patient handoff (Phase 13.8): registration lands here with
  // ?startVisit=1 so the consultation can be recorded immediately.
  const autoStartVisitRef = React.useRef(false)
  React.useEffect(() => {
    if (
      autoStartVisitRef.current ||
      !patient ||
      archived ||
      !canManage ||
      searchParams.get("startVisit") !== "1"
    ) {
      return
    }
    autoStartVisitRef.current = true
    setSearchParams({}, { replace: true })
    openVisit(null)
  }, [patient, archived, canManage, searchParams, setSearchParams, openVisit])

  // Command Palette "Start visit" for the current patient (Phase 13.8).
  React.useEffect(() => {
    const onStartVisitEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ patientId?: string }>).detail
      if (!patient || detail?.patientId !== patient.id) return
      openVisit(null)
    }
    window.addEventListener("dentallife:start-visit", onStartVisitEvent)
    return () => window.removeEventListener("dentallife:start-visit", onStartVisitEvent)
  }, [patient, openVisit])

  if (patientQuery.isPending) {
    return <p className="px-4 py-10 text-sm text-text-muted">Loading patient record…</p>
  }
  if (patientQuery.isError || !patient) {
    return (
      <div className="px-4 py-10">
        <p className="text-sm text-danger-text" role="alert">
          Could not load this patient. They may not exist or you may not have access.
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/patients">
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Back to patients
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="animate-in fade-in-0 mx-auto w-full max-w-[1400px] px-4 py-5 duration-300 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-2xl font-semibold tracking-[-0.02em] sm:text-[2rem] sm:leading-9">
              {patient.full_name}
            </h1>
            <Badge variant="neutral" className="tabular-nums">OP {patient.op_number}</Badge>
            {archived && <Badge variant="warning">Archived</Badge>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-text-muted">
            {ageLabel && <span className="font-medium text-text">{ageLabel}</span>}
            {patient.sex && <span>{patient.sex}</span>}
            {patient.blood_group && <span>Blood {patient.blood_group}</span>}
            {registrationDate && <span>Registered {formatDateIN(registrationDate)}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && !archived && (
            <Button variant="primary" onClick={() => openVisit(null)}>
              <Stethoscope data-icon="inline-start" aria-hidden="true" />
              New visit
            </Button>
          )}
          <Button variant="outline" onClick={() => setBookOpen(true)}>
            <CalendarPlus data-icon="inline-start" aria-hidden="true" />
            Book appointment
          </Button>
          {canManage && (
            <>
              <Button asChild variant="secondary">
                <Link to={`/patients/${patient.id}/edit`}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit patient
                </Link>
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="More patient actions"
                    className="text-text-muted"
                  >
                    <Ellipsis aria-hidden="true" />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="w-48">
                  <MenuItem
                    onSelect={() => setArchiveOpen(true)}
                    className={
                      "min-h-10 " +
                      (archived ? "" : "text-destructive data-[highlighted]:text-destructive")
                    }
                  >
                    {archived ? (
                      <ArchiveRestore aria-hidden="true" />
                    ) : (
                      <Archive aria-hidden="true" />
                    )}
                    {archived ? "Restore patient" : "Archive patient"}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </>
          )}
        </div>
      </header>

      {patient.medical_alerts && (
        <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-warning/50 bg-warning-soft px-4 py-3">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-text" />
          <p className="text-sm">
            <span className="font-semibold">Medical alerts:</span> {patient.medical_alerts}
          </p>
        </div>
      )}

      <dl
        className={`mt-5 grid grid-cols-2 divide-x divide-border border-y border-border ${
          savedFiles.length > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3"
        }`}
      >
        <Figure
          lead
          label="Next appointment"
          value={nextAppointment ? formatKolkataDateTime(nextAppointment.start_at) : "—"}
          sub={nextAppointment ? nextAppointment.reason || "Scheduled" : "Nothing upcoming"}
        />
        <Figure
          label="Last visit"
          value={visits[0] ? formatDateIN(visits[0].visited_at) : "—"}
          sub={visits[0] ? `${visits.length} visit${visits.length === 1 ? "" : "s"} recorded` : "No visits yet"}
        />
        <Figure
          label="Active treatment"
          value={activeTreatment ? activeTreatment.treatment_type.replaceAll("_", " ") : "—"}
          sub={
            activeTreatment
              ? `${activeTreatment.status.replaceAll("_", " ")}${activeTreatments > 1 ? ` · +${activeTreatments - 1} more` : ""}`
              : "Nothing active"
          }
        />
        {savedFiles.length > 0 && (
          <Figure
            label="Files"
            value={String(savedFiles.length)}
            sub="Photos & documents"
          />
        )}
      </dl>

      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-10">
          <Section title="Appointments" count={appointments.length}>
            {appointmentsQuery.isPending ? (
              <EmptyState icon={<CalendarPlus className="size-6" />} title="Loading appointments…" hint="Please wait a moment." />
            ) : appointments.length === 0 ? (
              <EmptyState
                icon={<CalendarPlus className="size-6" />}
                title="No appointments yet"
                hint="Book the first appointment to start the schedule for this patient."
                action={
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => setBookOpen(true)}>
                    Book appointment
                  </Button>
                }
              />
            ) : (
              <>
                {nextAppointment && (
                  <div className="mb-4 rounded-lg bg-primary-soft px-4 py-3">
                    <p className="text-xs font-semibold tracking-[0.14em] text-primary-hover uppercase">
                      Next appointment
                    </p>
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-heading text-lg font-semibold tabular-nums">
                        {formatKolkataDateTime(nextAppointment.start_at)}
                      </span>
                      <span className="text-sm text-text-muted">
                        {nextAppointment.reason || "No reason recorded"}
                      </span>
                      <Badge variant="scheduled">Scheduled</Badge>
                      {nextAppointment.invitation_status === "sent" && (
                        <span className="text-xs text-text-muted">Invitation requested</span>
                      )}
                      {nextAppointment.invitation_status === "failed" && (
                        <span className="text-xs text-danger-text">Invitation failed — retry from Calendar</span>
                      )}
                      {canManage && !archived && (
                        <Button
                          size="sm"
                          className="ml-auto"
                          onClick={() => openVisit(nextAppointment)}
                        >
                          Start visit
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                {pastAppointments.length > 0 && (
                  <ul className="divide-y divide-border">
                    {pastAppointments.map((appointment) => (
                      <li key={appointment.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
                        <span className="text-sm font-medium tabular-nums">
                          {formatKolkataDateTime(appointment.start_at)}
                        </span>
                        <span className="text-sm text-text-muted">{appointment.reason || "No reason recorded"}</span>
                        <Badge variant={appointment.status === "no_show" ? "no-show" : appointment.status}>
                          {appointment.status.replace("_", " ")}
                        </Badge>
                        {appointment.status === "scheduled" && appointment.start_at < now && (
                          <span className="text-xs text-warning-text">past due</span>
                        )}
                        {appointment.invitation_status === "sent" && (
                          <span className="text-xs text-text-muted">Invitation requested</span>
                        )}
                        {appointment.invitation_status === "failed" && (
                          <span className="text-xs text-danger-text">Invitation failed</span>
                        )}
                        {canManage &&
                          !archived &&
                          appointment.status === "scheduled" &&
                          (appointment.start_at < now ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="ml-auto"
                              onClick={() => setResolveAppt(appointment)}
                            >
                              Resolve
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="ml-auto"
                              onClick={() => openVisit(appointment)}
                            >
                              Start visit
                            </Button>
                          ))}
                        {appointment.status === "completed" &&
                          (visits.some((v) => v.appointment_id === appointment.id) ? (
                            <a
                              href="#visits"
                              className="ml-auto text-xs font-semibold text-primary underline-offset-4 hover:underline"
                            >
                              View visit
                            </a>
                          ) : (
                            canManage &&
                            !archived && (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="ml-auto"
                                onClick={() => openVisit(appointment)}
                              >
                                Record visit
                              </Button>
                            )
                          ))}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Section>

          <Section title="Visits" count={visits.length} id="visits">
            {visitsQuery.isPending ? (
              <EmptyState icon={<Stethoscope className="size-6" />} title="Loading visits…" hint="Please wait a moment." />
            ) : visits.length === 0 ? (
              <EmptyState
                icon={<Stethoscope className="size-6" />}
                title="No clinical visits yet"
                hint="Start a visit to record findings, diagnosis and procedures. Walk-ins do not need an appointment first."
                action={
                  canManage && !archived ? (
                    <Button variant="outline" size="sm" className="mt-2" onClick={() => openVisit(null)}>
                      New visit
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ol className="relative ml-1.5 border-l border-border">
                {visits.map((visit) => (
                  <VisitEntry key={visit.id} visit={visit} amendments={amendmentsByVisit.get(visit.id) ?? []} />
                ))}
              </ol>
            )}
          </Section>

          <Section title="Treatments" count={treatments.length}>
            {treatmentsQuery.isPending ? (
              <EmptyState icon={<ClipboardList className="size-6" />} title="Loading treatments…" hint="Please wait a moment." />
            ) : treatments.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="size-6" />}
                title="No treatments recorded"
                hint="Treatments saved on the patient form appear here with their progress."
              />
            ) : (
              <ul className="divide-y divide-border">
                {sortedTreatments.map((treatment) => {
                  const sessions = sessionsQuery.data?.get(treatment.id) ?? []
                  return (
                    <li key={treatment.id} className="py-3.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="font-heading text-base font-semibold capitalize">
                          {treatment.treatment_type.replaceAll("_", " ")}
                        </span>
                        <Badge variant="neutral" className="capitalize">{treatment.status.replaceAll("_", " ")}</Badge>
                        {treatment.treatment_date && (
                          <span className="ml-auto text-sm text-text-muted tabular-nums">
                            {formatDateIN(treatment.treatment_date)}
                          </span>
                        )}
                      </div>
                      {treatment.tooth_numbers && treatment.tooth_numbers.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {treatment.tooth_numbers.map((tooth) => (
                            <span
                              key={tooth}
                              className="rounded-sm border border-border-standard bg-surface px-1.5 py-0.5 text-xs font-medium tabular-nums"
                            >
                              {tooth}
                            </span>
                          ))}
                        </div>
                      )}
                      {treatment.description && (
                        <p className="mt-1.5 text-sm whitespace-pre-wrap text-text-muted">{treatment.description}</p>
                      )}
                      {treatment.notes && (
                        <p className="mt-1 text-sm whitespace-pre-wrap">{treatment.notes}</p>
                      )}
                      {sessions.length > 0 && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-text-muted">
                          <History aria-hidden="true" className="size-3.5" />
                          {sessions.length} session{sessions.length === 1 ? "" : "s"}:{" "}
                          {sessions.map((s) => formatDateIN(s.performed_at)).join(" · ")}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Section>
        </div>

        <aside className="space-y-10 lg:sticky lg:top-20">
          <section>
            <h2 className="border-b border-border pb-2 font-heading text-base font-semibold tracking-[-0.015em]">
              Patient details
            </h2>
            <dl className="mt-1">
              <DetailRow label="Date of birth" value={patient.date_of_birth ? formatDateIN(patient.date_of_birth) : null} />
              <DetailRow label="Recorded age" value={ageLabel && !patient.date_of_birth ? ageLabel : null} />
              <DetailRow label="Sex" value={patient.sex} />
              <DetailRow label="Blood group" value={patient.blood_group} />
              <DetailRow
                label="Phone"
                value={patient.phone}
                href={patient.phone ? `tel:${patient.phone.replace(/[^+\d]/g, "")}` : undefined}
              />
              <DetailRow label="Second phone" value={patient.phone_secondary} href={patient.phone_secondary ? `tel:${patient.phone_secondary.replace(/[^+\d]/g, "")}` : undefined} />
              <DetailRow label="Email" value={patient.email} href={patient.email ? `mailto:${patient.email}` : undefined} />
            </dl>
            {(patient.address || patient.general_notes) && (
              <dl className="mt-3 grid gap-3">
                {patient.address && (
                  <div>
                    <dt className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
                      <MapPin aria-hidden="true" className="size-3.5" /> Address
                    </dt>
                    <dd className="mt-0.5 text-sm whitespace-pre-wrap">{patient.address}</dd>
                  </div>
                )}
                {patient.general_notes && (
                  <div>
                    <dt className="text-xs font-medium text-text-muted">General notes</dt>
                    <dd className="mt-0.5 text-sm whitespace-pre-wrap">{patient.general_notes}</dd>
                  </div>
                )}
              </dl>
            )}
            <div className="mt-4 flex gap-2.5">
              {patient.phone && (
                <a
                  href={`tel:${patient.phone.replace(/[^+\d]/g, "")}`}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-border-standard bg-white px-4 text-sm font-semibold text-foreground shadow-elev-1 transition-colors hover:border-border-strong hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Phone aria-hidden="true" className="size-[18px] shrink-0" /> Call
                </a>
              )}
              {patient.email && (
                <a
                  href={`mailto:${patient.email}`}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-border-standard bg-white px-4 text-sm font-semibold text-foreground shadow-elev-1 transition-colors hover:border-border-strong hover:bg-hover-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Mail aria-hidden="true" className="size-[18px] shrink-0" /> Email
                </a>
              )}
            </div>
          </section>

          <Section
            title="Photos & documents"
            count={savedFiles.length}
            action={
              finalizedFiles.length > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={downloadingAll}
                  onClick={() => void handleDownloadAll()}
                >
                  <Download data-icon="inline-start" aria-hidden="true" />
                  {downloadingAll
                    ? `Preparing ${downloadAllProgress ?? 0}%`
                    : `Download all (${finalizedFiles.length})`}
                </Button>
              ) : undefined
            }
          >
            {filesQuery.isPending ? (
              <EmptyState icon={<FolderOpen className="size-6" />} title="Loading files…" hint="Please wait a moment." />
            ) : savedFiles.length === 0 ? (
              <EmptyState
                icon={<FolderOpen className="size-6" />}
                title="No files yet"
                hint="X-rays, photos and documents can be added from Edit record."
              />
            ) : (
              <div className="divide-y divide-border">
                {savedFiles.map((file) => (
                  <SavedPatientFileRow
                    key={file.id}
                    file={file}
                    visits={visits}
                    previewIndex={previewIndexForSaved(previewItems, file.id)}
                    canRemove={false}
                    busy={false}
                    onPreview={setPreviewIndex}
                    onRequestDelete={() => undefined}
                  />
                ))}
              </div>
            )}
          </Section>
        </aside>
      </div>

      <FilePreviewDialog
        open={previewIndex !== null}
        items={previewItems}
        index={previewIndex}
        onIndexChange={setPreviewIndex}
        onRemove={() => undefined}
        canRemove={() => false}
      />

      <ClinicalVisitDialog
        open={visitOpen}
        onOpenChange={(open) => {
          setVisitOpen(open)
          if (!open) setVisitAppointment(null)
        }}
        patient={{
          id: patient.id,
          full_name: patient.full_name,
          op_number: patient.op_number,
          phone: patient.phone,
          email: patient.email,
          medical_alerts: patient.medical_alerts,
        }}
        appointment={
          visitAppointment
            ? {
                id: visitAppointment.id,
                start_at: visitAppointment.start_at,
                reason: visitAppointment.reason,
                status: visitAppointment.status,
              }
            : null
        }
        treatmentSummary={
          activeTreatment
            ? `${activeTreatment.treatment_type.replaceAll("_", " ")} (${activeTreatment.status.replaceAll("_", " ")})`
            : null
        }
        unresolvedAppointment={
          !visitAppointment && unresolvedPastAppointment
            ? {
                id: unresolvedPastAppointment.id,
                start_at: unresolvedPastAppointment.start_at,
                reason: unresolvedPastAppointment.reason,
                status: unresolvedPastAppointment.status,
              }
            : null
        }
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: visitsKeys.patient(identity, patient.id),
          })
          void queryClient.invalidateQueries({
            queryKey: [...recordKey, "appointments"],
          })
        }}
        onBookFollowUp={() => setBookOpen(true)}
      />

      <AppointmentResolveDialog
        appointment={resolveAppt}
        saving={resolving}
        onOpenChange={(open) => !open && setResolveAppt(null)}
        onRecordPastVisit={(appt) => {
          setResolveAppt(null)
          openVisit(appt)
        }}
        onReschedule={(appt) => {
          setResolveAppt(null)
          setEditingAppt(appt)
          setBookOpen(true)
        }}
        onStatusChange={(status) => void handleResolveStatus(status)}
      />

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={(open) => {
          setBookOpen(open)
          if (!open) setEditingAppt(null)
        }}
        editingAppointment={editingAppt}
        prefillPatient={{
          id: patient.id,
          full_name: patient.full_name,
          op_number: patient.op_number,
          phone: patient.phone,
          email: patient.email,
        }}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: [...recordKey, "appointments"] })
        }}
      />

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={archived ? "Restore this patient?" : "Archive this patient?"}
        description={
          archived
            ? "The patient will become active again and visible in the directory."
            : "The patient will be hidden from the active directory. Their record and history are kept."
        }
        cancelLabel="Cancel"
        confirmLabel={archived ? "Restore patient" : "Archive patient"}
        tone="danger"
        confirmDisabled={archiving}
        onConfirm={() => void handleArchiveToggle()}
      />
    </div>
  )
}
