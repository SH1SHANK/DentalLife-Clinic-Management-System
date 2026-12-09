import * as React from "react"
import { AlertCircle, Check, ChevronsUpDown } from "lucide-react"
import { toast } from "sonner"
import {
  DashboardButton,
  DashboardConfirmDialog,
  DashboardPopover,
  DashboardPopoverContent,
  DashboardPopoverTrigger,
} from "@/components/block/dashboard-shell"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  isValidInviteEmail,
  saveAppointment,
  transitionAppointmentStatus,
  validateAppointmentSlot,
} from "@/lib/appointments"
import {
  SLOT_GRANULARITY_MINUTES,
  getTodayInKolkata,
  isoToKolkataParts,
  parseTimeToMinutes,
} from "@/lib/date"
import { searchPatients } from "@/lib/patient-search"
import { isSupabaseConfigured } from "@/lib/supabase"
import { cn } from "@/lib/utils"

export interface AppointmentPatientOption {
  id: string
  op_number: string
  full_name: string
  phone: string | null
  email?: string | null
}

export interface EditableAppointment {
  id: string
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
  const [patientOptions, setPatientOptions] = React.useState<
    AppointmentPatientOption[]
  >([])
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
    if (!open || !isSupabaseConfigured) return
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const { rows } = await searchPatients<AppointmentPatientOption>({
          query: patientSearch,
          limit: 15,
          select: "id, op_number, full_name, phone, email",
        })
        if (active) {
          setPatientOptions(rows)
        }
      } catch {
        // Ignore transient combobox search errors.
      }
    }, 150)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [open, patientSearch])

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
      const result = await saveAppointment({
        patientId: selectedPatient!.id,
        date,
        time24,
        endTime24,
        reason,
        notes,
        editingId: editingAppointment?.id,
      })

      if (!result.ok) {
        setFormError(result.message)
        return
      }

      toast.success(
        editingAppointment ? "Appointment updated." : "Appointment added.",
      )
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
      const result = await transitionAppointmentStatus(
        editingAppointment.id,
        "cancelled",
      )
      if (!result.ok) {
        setFormError(result.message)
        return
      }
      toast.success("Appointment cancelled.")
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

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingAppointment ? "Edit Appointment" : "Add Appointment"}
            </DialogTitle>
            <DialogDescription>
              Clinic hours: 9:00 AM to 8:00 PM (IST).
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
                <DashboardPopover
                  open={patientOpen}
                  onOpenChange={setPatientOpen}
                >
                  <DashboardPopoverTrigger asChild>
                    <DashboardButton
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
                    </DashboardButton>
                  </DashboardPopoverTrigger>
                  <DashboardPopoverContent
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
                              value={p.id}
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
                  </DashboardPopoverContent>
                </DashboardPopover>
                {errors.patient && <FieldError>{errors.patient}</FieldError>}
                {selectedPatient &&
                  (() => {
                    const email = selectedPatient.email?.trim() ?? ""
                    const hasValidEmail = isValidInviteEmail(email)
                    if (hasValidEmail) {
                      return (
                        <p className="text-xs text-muted-foreground">
                          Google Calendar invitation will be sent to {email}.
                        </p>
                      )
                    }
                    if (email) {
                      return (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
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
                    min="09:00"
                    max="20:00"
                    step={SLOT_GRANULARITY_MINUTES * 60}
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
                    min="09:00"
                    max="20:00"
                    step={SLOT_GRANULARITY_MINUTES * 60}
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
                <DashboardButton
                  variant="secondary"
                  size="md"
                  className="h-10 px-3 text-(--obsidian-dashboard-shell-danger)"
                  disabled={saving}
                  onClick={() => setCancelConfirmOpen(true)}
                >
                  Cancel appointment
                </DashboardButton>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <DashboardButton
                  variant="secondary"
                  size="md"
                  className="h-10 px-3"
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                >
                  Close
                </DashboardButton>
                <DashboardButton
                  type="submit"
                  variant="primary"
                  size="md"
                  className="h-10 px-4"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save"}
                </DashboardButton>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {editingAppointment && (
        <DashboardConfirmDialog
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
