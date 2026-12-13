import * as React from "react"
import { Link, useParams } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertCircle, ArrowLeft, CalendarPlus, Pencil } from "lucide-react"
import { useAuth, hasCapability } from "@/features/auth"
import { AppointmentDialog, listAppointmentsForPatient } from "@/features/appointments"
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
import { loadPatient, setPatientArchived, type PatientRow } from "../api/patients"
import { patientsKeys, patientRecordPolicy } from "../api/query-keys"
import { patientAgeLabel } from "../model/demographics"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border pt-5">
      <h2 className="font-heading text-section font-semibold tracking-[-0.015em]">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null
  return (
    <div>
      <dt className="text-xs font-medium text-text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap text-sm">{value}</dd>
    </div>
  )
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-text-muted">{children}</p>
}

function VisitEntry({
  visit,
  amendments,
}: {
  visit: VisitRecord
  amendments: VisitRevision[]
}) {
  const fields: [string, string | null][] = [
    ["Chief complaint", visit.chief_complaint],
    ["Diagnosis", visit.diagnosis],
    ["Clinical findings", visit.clinical_findings],
    ["Procedures performed", visit.procedures_performed],
    ["Clinical notes", visit.clinical_notes],
    ["Consent", visit.consent_details],
  ]
  return (
    <article className="border-b border-border py-4 first:pt-0 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-heading text-sm font-semibold">
          {formatKolkataDateTime(visit.visited_at)}
        </h3>
        {visit.finalized_at && <Badge variant="completed">Finalized</Badge>}
        {visit.amended_at && <Badge variant="checked-in">Amended</Badge>}
      </div>
      <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <Field key={label} label={label} value={value} />
        ))}
      </dl>
      {amendments.length > 0 && (
        <div className="mt-3 space-y-2">
          {amendments.map((amendment) => (
            <div key={amendment.id} className="rounded-md bg-warning-soft px-3 py-2 text-sm">
              <p className="font-medium">
                Amendment {amendment.revision_number} · {formatKolkataDateTime(amendment.amended_at)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-text">
                {amendment.amendment_reason}
              </p>
              {(amendment.previous_data.diagnosis || amendment.previous_data.chief_complaint) && (
                <p className="mt-1 text-xs text-text-muted">
                  Previously:{" "}
                  {[amendment.previous_data.chief_complaint, amendment.previous_data.diagnosis]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </article>
  )
}

/**
 * Read-oriented patient record (Phase 12.3): identity, contact and medical
 * summary first, then appointment/visit/treatment history and files.
 * Editing stays in the form at /patients/:id/edit.
 */
export function PatientRecordPage() {
  const { id } = useParams()
  const { state: authState } = useAuth()
  const queryClient = useQueryClient()
  const [bookOpen, setBookOpen] = React.useState(false)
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
  const previewItems = React.useMemo(
    () => buildPreviewItems(savedFiles, []),
    [savedFiles],
  )
  const ageLabel = patient ? patientAgeLabel(patient, getTodayInKolkata()) : null
  const archived = Boolean(patient?.archived_at)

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
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2 text-text-muted">
        <Link to="/patients">
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          All patients
        </Link>
      </Button>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-[-0.015em]">
              {patient.full_name}
            </h1>
            <Badge variant="neutral" className="tabular-nums">OP {patient.op_number}</Badge>
            {archived && <Badge variant="warning">Archived</Badge>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-text-muted">
            {ageLabel && <span>{ageLabel}</span>}
            {patient.sex && <span>{patient.sex}</span>}
            {patient.blood_group && <span>Blood {patient.blood_group}</span>}
            {patient.phone && <span className="tabular-nums">{patient.phone}</span>}
            {registrationDate && <span>Registered {formatDateIN(registrationDate)}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setBookOpen(true)}>
            <CalendarPlus data-icon="inline-start" aria-hidden="true" />
            Book appointment
          </Button>
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setArchiveOpen(true)}>
                {archived ? "Restore" : "Archive"}
              </Button>
              <Button asChild variant="primary">
                <Link to={`/patients/${patient.id}/edit`}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Edit record
                </Link>
              </Button>
            </>
          )}
        </div>
      </header>

      {patient.medical_alerts && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-text" />
          <p className="text-sm">
            <span className="font-semibold">Medical alerts:</span> {patient.medical_alerts}
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-8">
          <Section title="Appointments">
            {appointmentsQuery.isPending ? (
              <EmptyState>Loading appointments…</EmptyState>
            ) : appointments.length === 0 ? (
              <EmptyState>No appointments recorded yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {appointments.map((appointment) => (
                  <li key={appointment.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5">
                    <span className="text-sm font-medium tabular-nums">
                      {formatKolkataDateTime(appointment.start_at)}
                    </span>
                    <span className="text-sm text-text-muted">{appointment.reason || "No reason recorded"}</span>
                    <Badge variant={appointment.status === "no_show" ? "no-show" : appointment.status}>{appointment.status.replace("_", " ")}</Badge>
                    {appointment.invitation_status === "sent" && (
                      <span className="text-xs text-text-muted">Invitation requested</span>
                    )}
                    {appointment.invitation_status === "failed" && (
                      <span className="text-xs text-danger-text">Invitation failed</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Visits">
            {visitsQuery.isPending ? (
              <EmptyState>Loading visits…</EmptyState>
            ) : visits.length === 0 ? (
              <EmptyState>No clinical visits recorded yet.</EmptyState>
            ) : (
              visits.map((visit) => (
                <VisitEntry
                  key={visit.id}
                  visit={visit}
                  amendments={amendmentsByVisit.get(visit.id) ?? []}
                />
              ))
            )}
          </Section>

          <Section title="Treatments">
            {treatmentsQuery.isPending ? (
              <EmptyState>Loading treatments…</EmptyState>
            ) : treatments.length === 0 ? (
              <EmptyState>No treatments recorded yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {treatments.map((treatment) => {
                  const sessions = sessionsQuery.data?.get(treatment.id) ?? []
                  return (
                    <li key={treatment.id} className="py-2.5">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="text-sm font-medium capitalize">
                          {treatment.treatment_type.replaceAll("_", " ")}
                        </span>
                        {treatment.tooth_numbers && treatment.tooth_numbers.length > 0 && (
                          <span className="text-sm text-text-muted tabular-nums">
                            Teeth {treatment.tooth_numbers.join(", ")}
                          </span>
                        )}
                        <Badge variant="neutral" className="capitalize">{treatment.status.replaceAll("_", " ")}</Badge>
                        {treatment.treatment_date && (
                          <span className="text-sm text-text-muted tabular-nums">
                            {formatDateIN(treatment.treatment_date)}
                          </span>
                        )}
                      </div>
                      {treatment.description && (
                        <p className="mt-0.5 whitespace-pre-wrap text-sm text-text-muted">{treatment.description}</p>
                      )}
                      {sessions.length > 0 && (
                        <p className="mt-0.5 text-xs text-text-muted">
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

        <aside className="space-y-8">
          <Section title="Patient details">
            <dl className="grid gap-3">
              <Field label="Date of birth" value={patient.date_of_birth ? formatDateIN(patient.date_of_birth) : null} />
              <Field label="Recorded age" value={ageLabel && !patient.date_of_birth ? ageLabel : null} />
              <Field label="Sex" value={patient.sex} />
              <Field label="Blood group" value={patient.blood_group} />
              <Field label="Phone" value={patient.phone} />
              <Field label="Second phone" value={patient.phone_secondary} />
              <Field label="Email" value={patient.email} />
              <Field label="Address" value={patient.address} />
              <Field label="General notes" value={patient.general_notes} />
            </dl>
          </Section>

          <Section title="Photos & documents">
            {filesQuery.isPending ? (
              <EmptyState>Loading files…</EmptyState>
            ) : savedFiles.length === 0 ? (
              <EmptyState>No files yet. Files can be added from Edit record.</EmptyState>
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

      <AppointmentDialog
        open={bookOpen}
        onOpenChange={setBookOpen}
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
