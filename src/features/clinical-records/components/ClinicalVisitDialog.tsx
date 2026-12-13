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
import { formatKolkataDateTime } from "@/shared/lib/date"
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
}

function nowLocalInputValue(): string {
  const shifted = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
  return shifted.toISOString().slice(0, 16)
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
}: ClinicalVisitDialogProps) {
  const [chiefComplaint, setChiefComplaint] = React.useState("")
  const [diagnosis, setDiagnosis] = React.useState("")
  const [findings, setFindings] = React.useState("")
  const [procedures, setProcedures] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [consent, setConsent] = React.useState("")
  const [visitedAt, setVisitedAt] = React.useState(nowLocalInputValue)
  const [finalize, setFinalize] = React.useState(true)
  const [saving, setSaving] = React.useState<"save" | "followup" | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!open) return
    setChiefComplaint(appointment?.reason ?? "")
    setDiagnosis("")
    setFindings("")
    setProcedures("")
    setNotes("")
    setConsent("")
    setVisitedAt(nowLocalInputValue())
    setFinalize(true)
    setError(null)
    setSaving(null)
  }, [open, appointment?.id, patient.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const title = appointment
    ? appointment.status === "completed"
      ? "Record visit documentation"
      : "Start visit"
    : "Record walk-in visit"

  const save = async (mode: "save" | "followup") => {
    if (saving) return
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
      const visit = appointment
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
        : await createVisitRecord({ patientId: patient.id, ...payload })
      onSaved?.(visit)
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
      setSaving(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent mobileSheet className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {patient.full_name} · OP {patient.op_number}
            {appointment
              ? ` · ${formatKolkataDateTime(appointment.start_at)}${appointment.reason ? ` · ${appointment.reason}` : ""}`
              : " · Walk-in consultation"}
          </DialogDescription>
        </DialogHeader>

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
              <FieldLabel htmlFor="visit-at">Visit date &amp; time</FieldLabel>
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
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={Boolean(saving)}
            onClick={() => onOpenChange(false)}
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
