import * as React from "react"
import { AlertCircle, Check, ChevronsUpDown } from "lucide-react"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import {
  ConfirmDialog,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/ui/primitives/command"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/primitives/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import { Textarea } from "@/shared/ui/primitives/textarea"
import {
  isValidInviteEmail,
  saveAppointment,
  transitionAppointmentStatus,
  validateAppointmentSlot,
} from "@/features/appointments/api/appointments"
import {
  formatMinutes12h,
  getTodayInKolkata,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/shared/lib/date"
import { useClinicSettings } from "@/features/settings"

function minutesToTime24(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`
}
import { searchPatients } from "@/features/patients"
import { patientsKeys, patientsListPolicy } from "@/features/patients"
import { useAuth } from "@/features/auth"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { appointmentsKeys } from "@/features/appointments/api/query-keys"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"
import { isSupabaseConfigured } from "@/shared/config/env"
import { cn } from "@/shared/lib/utils"

export interface AppointmentPatientOption {
  id: string
  op_number: string
  full_name: string
  phone: string | null
  email?: string | null
}

export interface EditableAppointment {
  id: string
  updated_at: string
  patient_id: string
  patient_name: string
  patient_op: string
  patient_email?: string | null
  start_at: string
  end_at: string
  reason: string | null
  notes: string | null
}

interface AppointmentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialDate?: string
  initialTime?: string
  prefillPatient?: AppointmentPatientOption | null
  editingAppointment?: EditableAppointment | null
  onSaved: () => void
}

export function AppointmentDialog({
  open,
  onOpenChange,
  initialDate,
  initialTime,
  prefillPatient,
  editingAppointment,
  onSaved,
}: AppointmentDialogProps) {
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false)
  const [patientOpen, setPatientOpen] = React.useState(false)
  const [patientSearch, setPatientSearch] = React.useState("")
  const [debouncedPatientSearch, setDebouncedPatientSearch] = React.useState("")
  const { state: authState } = useAuth()
  const { settings: clinicSettings } = useClinicSettings()
  const queryClient = useQueryClient()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const patientOptionsQuery = useQuery({
    queryKey: patientsKeys.search(identity, debouncedPatientSearch, 15),
    queryFn: () =>
      searchPatients<AppointmentPatientOption>({
        query: debouncedPatientSearch,
        limit: 15,
        select: "id, op_number, full_name, phone, email",
      }),
    enabled: open && isSupabaseConfigured,
    ...patientsListPolicy,
  })
  const patientOptions = patientOptionsQuery.data?.rows ?? []
  const [selectedPatient, setSelectedPatient] =
    React.useState<AppointmentPatientOption | null>(null)
  const [date, setDate] = React.useState(getTodayInKolkata())
  const [time24, setTime24] = React.useState("10:00")
  const [endTime24, setEndTime24] = React.useState("10:30")
  const [reason, setReason] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)

  // Dialog mount initialization from props (controlled dialog; keyed remount avoided).
  React.useEffect(() => {
    if (!open) return
    setErrors({})
    setFormError(null)
    if (editingAppointment) {
      const startParts = isoToKolkataParts(editingAppointment.start_at)
      const endParts = isoToKolkataParts(editingAppointment.end_at)
      setSelectedPatient({
        id: editingAppointment.patient_id,
        full_name: editingAppointment.patient_name,
        op_number: editingAppointment.patient_op,
        phone: null,
        email: editingAppointment.patient_email ?? null,
      })
      setDate(startParts.date)
      setTime24(startParts.time24)
      setEndTime24(endParts.time24)
      setReason(editingAppointment.reason ?? "")
      setNotes(editingAppointment.notes ?? "")
    } else {
      setSelectedPatient(prefillPatient ?? null)
      setDate(initialDate ?? getTodayInKolkata())
      setTime24(initialTime ?? "10:00")
      const startMinutes = parseTimeToMinutes(initialTime ?? "10:00")
      const endMinutes = startMinutes + 30
      setEndTime24(
        `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`,
      )
      setReason("")
      setNotes("")
    }
  }, [open, editingAppointment, initialDate, initialTime, prefillPatient])

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPatientSearch(patientSearch)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [patientSearch])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingRef.current) return
    if (!isSupabaseConfigured) {
      setFormError(
        "Database connection is unavailable. Your entries are still here; try again when connected.",
      )
      return
    }

    const nextErrors = validateAppointmentSlot({
      hasPatient: Boolean(selectedPatient),
      date,
      time24,
      endTime24,
      settings: clinicSettings,
    })

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    setErrors({})
    setFormError(null)
    savingRef.current = true
    setSaving(true)

    try {
      const result = await trackCriticalOperation("appointment-save", () =>
        saveAppointment({
          patientId: selectedPatient!.id,
          date,
          time24,
          endTime24,
          reason,
          notes,
          editing: editingAppointment,
        }),
      )

      if (!result.ok) {
        if (result.stale) void queryClient.invalidateQueries({ queryKey: appointmentsKeys.all(identity) })
        setFormError(result.message)
        return
      }

      if (result.invitationFailed) {
        notifyError("Appointment saved. Open it in Calendar to retry the invitation.")
      } else {
        notifySuccess(editingAppointment ? "Appointment updated." : "Appointment added.")
      }
      onSaved()
      onOpenChange(false)
    } catch {
      setFormError(
        "Could not save the appointment. Check your connection and try again.",
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleCancelAppointment = async () => {
    if (!isSupabaseConfigured || !editingAppointment || savingRef.current)
      return
    savingRef.current = true
    setSaving(true)
    try {
      const result = await trackCriticalOperation("appointment-status", () =>
        transitionAppointmentStatus(editingAppointment, "cancelled"),
      )
      if (!result.ok) {
        if (result.stale) void queryClient.invalidateQueries({ queryKey: appointmentsKeys.all(identity) })
        setFormError(result.message)
        return
      }
      if (result.invitationFailed) {
        notifyError("Appointment cancelled. Open it in Calendar to retry the Google cancellation.")
      } else {
        notifySuccess("Appointment cancelled.")
      }
      onSaved()
      onOpenChange(false)
    } catch {
      setFormError(
        "Could not cancel the appointment. Check your connection and try again.",
      )
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const timeMin = clinicSettings.allowOutOfHours
    ? "00:00"
    : clinicSettings.openingTime
  const timeMax = clinicSettings.allowOutOfHours
    ? minutesToTime24(
        Math.floor(1439 / clinicSettings.slotIntervalMinutes) *
          clinicSettings.slotIntervalMinutes,
      )
    : clinicSettings.closingTime
  const timeStepSeconds = clinicSettings.slotIntervalMinutes * 60

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent mobileSheet className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingAppointment ? "Edit Appointment" : "Add Appointment"}
            </DialogTitle>
            <DialogDescription>
              Clinic hours: {formatMinutes12h(clinicSettings.openingMinutes)} to{" "}
              {formatMinutes12h(clinicSettings.closingMinutes)} (IST).
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleSave}
            className="flex flex-col gap-4"
            noValidate
          >
            {formError && (
              <Alert variant="destructive">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <FieldGroup className="gap-4">
              <Field data-invalid={Boolean(errors.patient) || undefined}>
                <FieldLabel htmlFor="appt-patient">Patient</FieldLabel>
                <Popover
                  open={patientOpen}
                  onOpenChange={setPatientOpen}
                >
                  <PopoverTrigger asChild>
                    <Button
                      id="appt-patient"
                      variant="secondary"
                      size="md"
                      role="combobox"
                      aria-expanded={patientOpen}
                      aria-invalid={Boolean(errors.patient)}
                      className="h-11 w-full justify-between font-normal"
                    >
                      {selectedPatient ? (
                        <span className="truncate">
                          {selectedPatient.full_name} (
                          {selectedPatient.op_number})
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Search patient by name, phone, or OP No...
                        </span>
                      )}
                      <ChevronsUpDown
                        className="ml-2 size-4 shrink-0 opacity-60"
                        aria-hidden="true"
                      />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                    align="start"
                  >
                    <Command>
                      <CommandInput
                        placeholder="Type name, phone, or OP No..."
                        value={patientSearch}
                        onValueChange={setPatientSearch}
                      />
                      <CommandList>
                        <CommandEmpty>No patient found.</CommandEmpty>
                        <CommandGroup>
                          {patientOptions.map((p) => (
                            <CommandItem
                              key={p.id}
                              // cmdk filters by `value`; using the UUID made
                              // typed searches match nothing (Phase 11.9 audit).
                              value={`${p.full_name} ${p.op_number} ${p.phone ?? ""} ${p.email ?? ""}`}
                              onSelect={() => {
                                setSelectedPatient(p)
                                setPatientOpen(false)
                                setErrors((prev) => ({ ...prev, patient: "" }))
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 size-4",
                                  selectedPatient?.id === p.id
                                    ? "opacity-100"
                                    : "opacity-0",
                                )}
                                aria-hidden="true"
                              />
                              <span className="truncate">{p.full_name}</span>
                              {p.phone && (
                                <span className="ml-auto truncate text-xs text-muted-foreground">
                                  {p.phone}
                                </span>
                              )}
                              <span className="text-xs tabular-nums text-muted-foreground">
                                {p.op_number}
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {errors.patient && <FieldError>{errors.patient}</FieldError>}
                {selectedPatient &&
                  (() => {
                    const email = selectedPatient.email?.trim() ?? ""
                    const hasValidEmail = isValidInviteEmail(email)
                    if (hasValidEmail) {
                      return (
                        <p className="wrap-anywhere text-xs text-muted-foreground">
                          If Google Calendar is connected, it can invite {email}.
                        </p>
                      )
                    }
                    if (email) {
                      return (
                        <p className="text-xs text-warning-text">
                          Patient email is invalid; appointment will save
                          without a calendar invitation.
                        </p>
                      )
                    }
                    return (
                      <p className="text-xs text-muted-foreground">
                        No patient email on file; appointment will save without
                        a calendar invitation.
                      </p>
                    )
                  })()}
              </Field>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.date) || undefined}>
                  <FieldLabel htmlFor="appt-date">Date</FieldLabel>
                  <Input
                    id="appt-date"
                    type="date"
                    min={getTodayInKolkata()}
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value)
                      setErrors((prev) => ({ ...prev, date: "" }))
                    }}
                    aria-invalid={Boolean(errors.date)}
                    className="h-11 tabular-nums"
                  />
                  {errors.date && <FieldError>{errors.date}</FieldError>}
                </Field>

                <Field data-invalid={Boolean(errors.time24) || undefined}>
                  <FieldLabel htmlFor="appt-time">Time</FieldLabel>
                  <Input
                    id="appt-time"
                    type="time"
                    min={timeMin}
                    max={timeMax}
                    step={timeStepSeconds}
                    value={time24}
                    onChange={(e) => {
                      setTime24(e.target.value)
                      setErrors((prev) => ({ ...prev, time24: "" }))
                    }}
                    aria-invalid={Boolean(errors.time24)}
                    className="h-11 tabular-nums"
                  />
                  {errors.time24 && <FieldError>{errors.time24}</FieldError>}
                </Field>

                <Field data-invalid={Boolean(errors.endTime24) || undefined}>
                  <FieldLabel htmlFor="appt-end-time">End time</FieldLabel>
                  <Input
                    id="appt-end-time"
                    type="time"
                    min={timeMin}
                    max={timeMax}
                    step={timeStepSeconds}
                    value={endTime24}
                    onChange={(event) => {
                      setEndTime24(event.target.value)
                      setErrors((prev) => ({ ...prev, endTime24: "" }))
                    }}
                    aria-invalid={Boolean(errors.endTime24)}
                    className="h-11 tabular-nums"
                  />
                  {errors.endTime24 && (
                    <FieldError>{errors.endTime24}</FieldError>
                  )}
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="appt-reason">
                  Reason for visit (optional)
                </FieldLabel>
                <Input
                  id="appt-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="For example, tooth pain or follow-up"
                  className="h-11"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="appt-notes">Notes (optional)</FieldLabel>
                <Textarea
                  id="appt-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Procedure or visit note..."
                />
              </Field>
            </FieldGroup>

            <div className="flex items-center justify-between gap-2 pt-2">
              {editingAppointment ? (
                <Button
                  variant="secondary"
                  size="md"
                  className="h-10 px-3 text-(--shell-danger)"
                  disabled={saving}
                  onClick={() => setCancelConfirmOpen(true)}
                >
                  Cancel appointment
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  className="h-10 px-3"
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="h-10 px-4"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save"}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {editingAppointment && (
        <ConfirmDialog
          open={cancelConfirmOpen}
          onOpenChange={setCancelConfirmOpen}
          title="Cancel appointment"
          description={`This will cancel the appointment for ${editingAppointment.patient_name}.`}
          cancelLabel="Keep"
          confirmLabel="Cancel appointment"
          tone="danger"
          onConfirm={handleCancelAppointment}
        />
      )}
    </>
  )
}
