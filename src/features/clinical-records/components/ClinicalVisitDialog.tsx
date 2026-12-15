import * as React from "react"
import { AlertCircle } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Checkbox } from "@/shared/ui/primitives/checkbox"
import { Field, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Textarea } from "@/shared/ui/primitives/textarea"
import { notifySuccess } from "@/shared/lib/toast"
import { reportTelemetryEvent } from "@/shared/lib/telemetry-emit"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import {
  PhotosDocumentsSection,
  uploadPatientFileBatch,
  useStagedPatientFiles,
} from "@/features/patient-files"
import { useModEnterSubmit } from "@/shared/lib/keyboard"
import {
  formatKolkataDateTime,
  getTodayInKolkata,
  isoToKolkataParts,
} from "@/shared/lib/date"
import {
  completeAppointmentWithVisit,
  createVisitRecord,
  type VisitRecord,
} from "../api/visits"

export interface ConsultationPatient {
  id: string
  full_name: string
  op_number: string
  phone: string | null
  email?: string | null
  medical_alerts?: string | null
}

export interface ConsultationAppointment {
  id: string
  start_at: string
  reason: string | null
  status: string
}

interface ClinicalVisitDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  patient: ConsultationPatient
  /** Null for a walk-in consultation with no appointment. */
  appointment?: ConsultationAppointment | null
  onSaved?: (visit: VisitRecord) => void
  /** Host opens its existing booking dialog (prefilled) after a save. */
  onBookFollowUp?: (patient: ConsultationPatient) => void
  /** Active-treatment context shown quietly under the patient alerts. */
  treatmentSummary?: string | null
  /**
   * Independent-visit mode only: an unresolved earlier appointment that
   * the doctor may explicitly choose to associate with this visit.
   * Never associated automatically.
   */
  unresolvedAppointment?: ConsultationAppointment | null
}

function nowLocalInputValue(): string {
  const shifted = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
  return shifted.toISOString().slice(0, 16)
}

function toLocalInputValue(iso: string): string {
  const shifted = new Date(
    new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000,
  )
  return shifted.toISOString().slice(0, 16)
}

/** Retrospective = documenting an encounter scheduled/held on an earlier day. */
function isRetrospectiveAppointment(
  appointment: ConsultationAppointment | null | undefined,
): boolean {
  if (!appointment) return false
  if (appointment.status === "completed") return true
  return isoToKolkataParts(appointment.start_at).date < getTodayInKolkata()
}

interface VisitFormSnapshot {
  chiefComplaint: string
  diagnosis: string
  findings: string
  procedures: string
  notes: string
  consent: string
  visitedAt: string
  finalize: boolean
  associateUnresolved: boolean
}

function mapSaveError(error: unknown): string {
  const message = error instanceof Error ? error.message : ""
  if (/only scheduled/i.test(message)) {
    return "This appointment was already completed. Reload and record the documentation instead."
  }
  if (/cancelled/i.test(message)) {
    return "This appointment is cancelled, so a visit cannot be recorded against it."
  }
  if (/patient unavailable|archived/i.test(message)) {
    return "This patient is archived and cannot receive a new visit. Restore the patient first."
  }
  return "Could not save the visit. Check your connection and try again."
}

/**
 * Dedicated consultation workspace (Phase 13.6): documents one encounter
 * and, for appointment-originated visits, completes that appointment in
 * the same server transaction. Walk-ins never invent an appointment.
 * Follow-up booking is delegated to the host's existing appointment
 * dialog so booking behavior stays single-sourced.
 */
export function ClinicalVisitDialog({
  open,
  onOpenChange,
  patient,
  appointment = null,
  onSaved,
  onBookFollowUp,
  treatmentSummary,
  unresolvedAppointment = null,
}: ClinicalVisitDialogProps) {
  const [chiefComplaint, setChiefComplaint] = React.useState("")
  const [diagnosis, setDiagnosis] = React.useState("")
  const [findings, setFindings] = React.useState("")
  const [procedures, setProcedures] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [consent, setConsent] = React.useState("")
  const [visitedAt, setVisitedAt] = React.useState(nowLocalInputValue)
  const [finalize, setFinalize] = React.useState(true)
  const staged = useStagedPatientFiles()
  // Set once the visit row exists: a retry after a partial file-upload
  // failure reuses it instead of creating a duplicate visit.
  const savedVisitRef = React.useRef<VisitRecord | null>(null)
  const [saving, setSaving] = React.useState<"save" | "followup" | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [associateUnresolved, setAssociateUnresolved] = React.useState(false)
  const retrospective = isRetrospectiveAppointment(appointment)
  // Dirty-protection (mirrors AppointmentDialog): snapshot the initialized
  // fields on open and intercept closes (Escape / X / Cancel) while dirty.
  // Staged-but-unsaved files count as dirty work — closing would lose them.
  const [initialSnapshot, setInitialSnapshot] = React.useState<VisitFormSnapshot | null>(null)
  const [showDiscardConfirm, setShowDiscardConfirm] = React.useState(false)
  // Render-time mirror of savedVisitRef for the discard copy below.
  const [visitSaved, setVisitSaved] = React.useState(false)
  const savingRef = React.useRef(false)
  const justSavedRef = React.useRef(false)
  const allowCloseRef = React.useRef(false)
  const keepEditingRef = React.useRef<HTMLButtonElement>(null)

  // Dialog mount initialization from props (controlled dialog; keyed remount avoided).
  React.useEffect(() => {
    if (!open) return
    const nextChiefComplaint = appointment?.reason ?? ""
    // Appointment-based visits today default the encounter to now;
    // retrospective documentation defaults to the scheduled encounter
    // time (still explicitly editable below) — never silently today.
    const nextVisitedAt =
      appointment && isRetrospectiveAppointment(appointment)
        ? toLocalInputValue(appointment.start_at)
        : nowLocalInputValue()
    setChiefComplaint(nextChiefComplaint)
    setDiagnosis("")
    setFindings("")
    setProcedures("")
    setNotes("")
    setConsent("")
    setVisitedAt(nextVisitedAt)
    setFinalize(true)
    staged.reset()
    savedVisitRef.current = null
    setVisitSaved(false)
    setError(null)
    setSaving(null)
    savingRef.current = false
    justSavedRef.current = false
    allowCloseRef.current = false
    setShowDiscardConfirm(false)
    setAssociateUnresolved(false)
    setInitialSnapshot({
      chiefComplaint: nextChiefComplaint,
      diagnosis: "",
      findings: "",
      procedures: "",
      notes: "",
      consent: "",
      visitedAt: nextVisitedAt,
      finalize: true,
      associateUnresolved: false,
    })
  }, [open, appointment?.id, patient.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const fieldsDirty =
    initialSnapshot !== null &&
    (initialSnapshot.chiefComplaint.trim() !== chiefComplaint.trim() ||
      initialSnapshot.diagnosis.trim() !== diagnosis.trim() ||
      initialSnapshot.findings.trim() !== findings.trim() ||
      initialSnapshot.procedures.trim() !== procedures.trim() ||
      initialSnapshot.notes.trim() !== notes.trim() ||
      initialSnapshot.consent.trim() !== consent.trim() ||
      initialSnapshot.visitedAt !== visitedAt ||
      initialSnapshot.finalize !== finalize ||
      initialSnapshot.associateUnresolved !== associateUnresolved)
  const isDirty = fieldsDirty || staged.hasFiles

  React.useEffect(() => {
    if (showDiscardConfirm) keepEditingRef.current?.focus()
  }, [showDiscardConfirm])

  const handleOpenChange = (next: boolean) => {
    if (next) {
      onOpenChange(true)
      return
    }
    if (savingRef.current) return
    if (justSavedRef.current || allowCloseRef.current) {
      setShowDiscardConfirm(false)
      onOpenChange(false)
      return
    }
    // Escape while the confirmation is showing returns to editing.
    if (showDiscardConfirm) {
      setShowDiscardConfirm(false)
      return
    }
    if (isDirty) {
      setShowDiscardConfirm(true)
      return
    }
    onOpenChange(false)
  }

  const confirmDiscard = () => {
    allowCloseRef.current = true
    setShowDiscardConfirm(false)
    onOpenChange(false)
  }

  const title = appointment
    ? retrospective
      ? "Record past visit"
      : "Start visit"
    : "New visit"

  const save = async (mode: "save" | "followup") => {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(mode)
    setError(null)
    const payload = {
      visitedAt: visitedAt ? new Date(visitedAt).toISOString() : undefined,
      chiefComplaint: chiefComplaint.trim() || null,
      clinicalFindings: findings.trim() || null,
      diagnosis: diagnosis.trim() || null,
      clinicalNotes: notes.trim() || null,
      proceduresPerformed: procedures.trim() || null,
      consentDetails: consent.trim() || null,
      finalize,
    }
    try {
      let visit = savedVisitRef.current
      if (!visit) {
        visit = appointment
          ? appointment.status === "completed"
            ? await createVisitRecord({
                patientId: patient.id,
                appointmentId: appointment.id,
                ...payload,
              })
            : await completeAppointmentWithVisit({
                appointmentId: appointment.id,
                ...payload,
              })
          : associateUnresolved && unresolvedAppointment
            ? // Explicit doctor choice: create today's encounter against the
              // earlier appointment (the RPC completes that appointment).
              await createVisitRecord({
                patientId: patient.id,
                appointmentId: unresolvedAppointment.id,
                ...payload,
              })
            : // Independent visit: no appointment is read or modified.
              await createVisitRecord({ patientId: patient.id, ...payload })
        savedVisitRef.current = visit
        setVisitSaved(true)
        reportTelemetryEvent("visit_workflow_completed", {
          origin: appointment ? "appointment" : "new_visit",
        })
      }
      // Attach staged clinical files now that the visit exists. Partial
      // failures keep the dialog open: the visit is saved, remaining
      // files can be retried here, and a re-save reuses savedVisitRef
      // instead of duplicating the visit.
      const stagedSnapshot = staged.files.filter((f) => f.status !== "uploading")
      if (stagedSnapshot.length > 0) {
        // Link locally first (state updates are async — the upload must
        // receive the linked items, not the pre-update snapshot).
        const linkedSnapshot = stagedSnapshot.map((item) =>
          item.visitId === visit.id ? item : { ...item, visitId: visit.id },
        )
        for (const item of stagedSnapshot) {
          if (item.visitId !== visit.id) {
            staged.update(item.localId, { visitId: visit.id })
          }
        }
        const uploads = await trackCriticalOperation("clinical-file-upload", () =>
          uploadPatientFileBatch(patient.id, linkedSnapshot, staged.applyProgress, (localId) =>
            staged.signalFor(localId),
          ),
        )
        if (uploads.failed > 0) {
          setError(
            `Visit saved, but ${uploads.failed} ${uploads.failed === 1 ? "file" : "files"} couldn't upload. Retry the files below, or close — the visit itself is saved.`,
          )
          return
        }
      }
      onSaved?.(visit)
      justSavedRef.current = true
      onOpenChange(false)
      if (mode === "followup" && onBookFollowUp) {
        notifySuccess("Visit saved. Now book the follow-up appointment.")
        onBookFollowUp(patient)
      } else {
        notifySuccess("Visit saved.")
      }
    } catch (err) {
      setError(mapSaveError(err))
    } finally {
      savingRef.current = false
      setSaving(null)
    }
  }

  // Cmd/Ctrl+Enter saves from anywhere in the dialog; plain Enter keeps its
  // native meaning (notably newlines in the textareas).
  useModEnterSubmit(open && !saving, () => void save("save"))

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent mobileSheet className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {patient.full_name} · OP {patient.op_number}
            {appointment
              ? ` · Associated appointment ${formatKolkataDateTime(appointment.start_at)}${appointment.reason ? ` · ${appointment.reason}` : ""}`
              : " · Independent consultation — no appointment will be changed"}
          </DialogDescription>
        </DialogHeader>

        {retrospective && (
          <p className="rounded-md border border-warning/50 bg-warning-soft px-3 py-2 text-sm">
            <span className="font-semibold">Retrospective documentation:</span>{" "}
            the encounter date below is when the consultation actually
            occurred; this record is being entered now.
          </p>
        )}

        {!appointment && unresolvedAppointment && (
          <div className="rounded-md border border-border bg-surface-low px-3 py-2.5">
            <p className="text-sm">
              <span className="font-semibold">Unresolved appointment:</span>{" "}
              {formatKolkataDateTime(unresolvedAppointment.start_at)}
              {unresolvedAppointment.reason
                ? ` · ${unresolvedAppointment.reason}`
                : ""}{" "}
              is still scheduled from earlier. It will not be changed unless
              you associate this visit with it.
            </p>
            <label className="mt-2 flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox
                checked={associateUnresolved}
                onCheckedChange={(checked) =>
                  setAssociateUnresolved(checked === true)
                }
                disabled={Boolean(saving)}
              />
              Associate this visit with that appointment (completes it on save)
            </label>
          </div>
        )}

        {patient.medical_alerts && (
          <div className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning-soft px-3 py-2">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-text" />
            <p className="text-sm">
              <span className="font-semibold">Medical alerts:</span> {patient.medical_alerts}
            </p>
          </div>
        )}

        {treatmentSummary && (
          <p className="text-sm text-text-muted">
            <span className="font-semibold text-text">Active treatment:</span>{" "}
            {treatmentSummary}
          </p>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="grid max-h-[60dvh] gap-3 overflow-y-auto pr-1">
          <Field>
            <FieldLabel htmlFor="visit-chief-complaint">Chief complaint</FieldLabel>
            <Input
              id="visit-chief-complaint"
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              disabled={Boolean(saving)}
              autoFocus
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="visit-diagnosis">Diagnosis</FieldLabel>
            <Input
              id="visit-diagnosis"
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              disabled={Boolean(saving)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="visit-findings">Clinical findings</FieldLabel>
            <Textarea
              id="visit-findings"
              rows={3}
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              disabled={Boolean(saving)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="visit-procedures">Procedures performed</FieldLabel>
            <Textarea
              id="visit-procedures"
              rows={2}
              value={procedures}
              onChange={(e) => setProcedures(e.target.value)}
              disabled={Boolean(saving)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="visit-notes">Clinical notes</FieldLabel>
            <Textarea
              id="visit-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={Boolean(saving)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="visit-consent">Consent details (optional)</FieldLabel>
              <Input
                id="visit-consent"
                value={consent}
                onChange={(e) => setConsent(e.target.value)}
                disabled={Boolean(saving)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="visit-at">Encounter date &amp; time</FieldLabel>
              <Input
                id="visit-at"
                type="datetime-local"
                value={visitedAt}
                onChange={(e) => setVisitedAt(e.target.value)}
                disabled={Boolean(saving)}
              />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox
              checked={finalize}
              onCheckedChange={(checked) => setFinalize(checked === true)}
              disabled={Boolean(saving)}
            />
            Finalize visit now (amendments still possible with a reason)
          </label>
          <PhotosDocumentsSection
            patientId={patient.id}
            isNew={false}
            visits={[]}
            savedFiles={[]}
            staged={staged}
            canDeleteSavedFile={() => false}
            onDeleteSavedFile={async () => false}
            onUploadStagedFiles={(targetPatientId, items) =>
              trackCriticalOperation("clinical-file-upload", () =>
                uploadPatientFileBatch(
                  targetPatientId,
                  items,
                  staged.applyProgress,
                  (localId) => staged.signalFor(localId),
                ),
              )
            }
          />
        </div>

        {showDiscardConfirm && (
          <div
            role="alertdialog"
            aria-labelledby="visit-discard-title"
            aria-describedby="visit-discard-desc"
            className="rounded-md border border-warning/50 bg-warning-soft/60 px-3 py-3"
          >
            <p id="visit-discard-title" className="text-sm font-semibold">
              Discard changes?
            </p>
            <p id="visit-discard-desc" className="mt-1 text-sm text-text-muted">
              {fieldsDirty
                ? "You have unsaved changes in this visit. Closing now will lose them."
                : "Staged files haven't been uploaded yet. Closing now will lose them."}
              {visitSaved ? " The visit itself is saved." : ""}
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Button
                ref={keepEditingRef}
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setShowDiscardConfirm(false)}
              >
                Keep editing
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="text-danger"
                onClick={confirmDiscard}
              >
                Discard
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={Boolean(saving)}
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={Boolean(saving)}
            onClick={() => void save("save")}
          >
            {saving === "save" ? "Saving…" : "Save visit"}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={Boolean(saving)}
            onClick={() => void save("followup")}
          >
            {saving === "followup" ? "Saving…" : "Save and book follow-up"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
