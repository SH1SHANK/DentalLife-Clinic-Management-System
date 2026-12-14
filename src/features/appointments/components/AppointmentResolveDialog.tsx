import * as React from "react"
import { Ban, CalendarDays, Check, Stethoscope, UserX } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import { ConfirmDialog } from "@/shared/ui/composites"
import { formatDateIN, formatKolkataDateTime } from "@/shared/lib/date"
import type {
  AppointmentStatus,
  NormalizedAppointment,
} from "../api/appointments"

interface AppointmentResolveDialogProps {
  appointment: NormalizedAppointment | null
  /** True while a status transition is being saved by the host. */
  saving: boolean
  onOpenChange: (open: boolean) => void
  /** Document the encounter that actually happened (retrospective visit). */
  onRecordPastVisit: (appointment: NormalizedAppointment) => void
  /** Move the appointment to a new date/time via the booking dialog. */
  onReschedule: (appointment: NormalizedAppointment) => void
  /** Host applies the status transition (completed / no_show / cancelled). */
  onStatusChange: (status: AppointmentStatus) => void
}

function ResolveOption({
  icon: Icon,
  title,
  description,
  variant = "secondary",
  danger = false,
  disabled,
  onClick,
}: {
  icon: React.ElementType
  title: string
  description: string
  variant?: "primary" | "secondary" | "ghost"
  danger?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant={variant}
      disabled={disabled}
      onClick={onClick}
      className={
        "h-auto w-full min-w-0 shrink justify-start gap-3 whitespace-normal px-4 py-3 text-left " +
        (danger ? "text-destructive hover:text-destructive" : "")
      }
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex min-w-0 flex-col items-start gap-0.5 whitespace-normal">
        <span className="text-sm leading-5 font-semibold whitespace-normal">{title}</span>
        <span
          className={
            "text-xs leading-4 font-normal whitespace-normal " +
            (variant === "primary" ? "opacity-80" : "text-text-muted")
          }
        >
          {description}
        </span>
      </span>
    </Button>
  )
}

/**
 * Past-due appointment resolution (Clinical Workflow Correction): the
 * doctor states what actually happened instead of the system inferring it.
 * Recording a past visit is retrospective documentation; the other options
 * move/complete/cancel the appointment without inventing a visit.
 */
export function AppointmentResolveDialog({
  appointment,
  saving,
  onOpenChange,
  onRecordPastVisit,
  onReschedule,
  onStatusChange,
}: AppointmentResolveDialogProps) {
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false)

  // Reset transient confirm state when the target appointment changes (prop sync).
  React.useEffect(() => {
    if (!appointment) setCancelConfirmOpen(false)
  }, [appointment])

  return (
    <>
      <Dialog
        open={Boolean(appointment)}
        onOpenChange={(open) => !saving && onOpenChange(open)}
      >
        <DialogContent mobileSheet className="max-w-md">
          {appointment && (
            <>
              <DialogHeader>
                <DialogTitle>Resolve appointment</DialogTitle>
                <DialogDescription>
                  {appointment.patient_name} · OP {appointment.patient_op} ·{" "}
                  {formatDateIN(appointment.date)} · {appointment.timeLabel}–
                  {appointment.endLabel} · {formatKolkataDateTime(appointment.start_at)}
                  {appointment.reason ? ` · ${appointment.reason}` : ""}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <ResolveOption
                  icon={Stethoscope}
                  title="Record past visit"
                  description="Document the consultation that actually happened, on its real date."
                  variant="primary"
                  disabled={saving}
                  onClick={() => onRecordPastVisit(appointment)}
                />
                <ResolveOption
                  icon={CalendarDays}
                  title="Reschedule"
                  description="Move this appointment to a new date and time."
                  disabled={saving}
                  onClick={() => onReschedule(appointment)}
                />
                <ResolveOption
                  icon={Check}
                  title="Complete without visit"
                  description="Mark completed — no clinical documentation for this appointment."
                  disabled={saving}
                  onClick={() => onStatusChange("completed")}
                />
                <ResolveOption
                  icon={UserX}
                  title="Mark no-show"
                  description="The patient did not attend."
                  disabled={saving}
                  onClick={() => onStatusChange("no_show")}
                />
                <ResolveOption
                  icon={Ban}
                  title="Cancel appointment"
                  description="Cancel the unresolved appointment."
                  variant="ghost"
                  danger
                  disabled={saving}
                  onClick={() => setCancelConfirmOpen(true)}
                />
                {saving && (
                  <p className="text-center text-sm text-text-muted">Saving…</p>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelConfirmOpen}
        onOpenChange={setCancelConfirmOpen}
        title="Cancel appointment?"
        description={`This will cancel the unresolved appointment for ${appointment?.patient_name ?? "this patient"}.`}
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        tone="danger"
        confirmDisabled={saving}
        onConfirm={() => onStatusChange("cancelled")}
      />
    </>
  )
}
