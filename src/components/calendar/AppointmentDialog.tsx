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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { stripSearchSeparators } from "@/lib/clinic"
import {
  OPD_END_HOUR,
  OPD_START_HOUR,
  SLOT_GRANULARITY_MINUTES,
  formatTime12h,
  getCurrentTimeInKolkata,
  getTodayInKolkata,
  isoToKolkataParts,
  isValidDateKey,
  kolkataDateTimeToIso,
  parseTimeToMinutes,
} from "@/lib/date"
import { supabase } from "@/lib/supabase"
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
        `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`
      )
      setReason("")
      setNotes("")
    }
  }, [open, editingAppointment, initialDate, initialTime, prefillPatient])

  React.useEffect(() => {
    if (!open || !supabase) return
    let active = true
    const timer = window.setTimeout(async () => {
      const q = patientSearch.trim()
      let req = supabase!
        .from("patients")
        .select("id, op_number, full_name, phone, email")
        .is("archived_at", null)
        .order("updated_at", { ascending: false })
        .limit(15)

      if (q) {
        const stripped = stripSearchSeparators(q)
        req = req.or(
          `full_name.ilike.%${q}%,op_number.ilike.%${stripped}%,phone.ilike.%${stripped}%,phone_secondary.ilike.%${stripped}%`
        )
      }
      const { data } = await req
      if (active && data) {
        setPatientOptions(data as AppointmentPatientOption[])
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
    if (!supabase) {
      setFormError("Database connection is unavailable. Your entries are still here; try again when connected.")
      return
    }

    const nextErrors: Record<string, string> = {}
    if (!selectedPatient) {
      nextErrors.patient = "Select a patient."
    }

    const today = getTodayInKolkata()
    const nowTime = getCurrentTimeInKolkata()

    if (!date || !isValidDateKey(date)) {
      nextErrors.date = "Select a date."
    } else if (date < today) {
      nextErrors.date = "Date cannot be in the past."
    }

    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time24)) {
      nextErrors.time24 = "Select a time."
    } else {
      const mins = parseTimeToMinutes(time24)
      if (mins < OPD_START_HOUR * 60 || mins > OPD_END_HOUR * 60) {
        nextErrors.time24 = "Time must be between 09:00 AM and 08:00 PM."
      } else if (mins % SLOT_GRANULARITY_MINUTES !== 0) {
        nextErrors.time24 = "Use 15-minute slot intervals."
      } else if (date === today && time24 < nowTime) {
        nextErrors.time24 = "Time cannot be in the past for today."
      }
    }

    const startMinutes = parseTimeToMinutes(time24)
    const endMinutes = parseTimeToMinutes(endTime24)
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(endTime24)) {
      nextErrors.endTime24 = "Select an end time."
    } else if (endMinutes <= startMinutes) {
      nextErrors.endTime24 = "End time must be later than start time."
    } else if (endMinutes > OPD_END_HOUR * 60) {
      nextErrors.endTime24 = "The appointment must end by 08:00 PM."
    } else if (endMinutes % SLOT_GRANULARITY_MINUTES !== 0) {
      nextErrors.endTime24 = "Use 15-minute slot intervals."
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    const startIso = kolkataDateTimeToIso(date, time24)
    const endIso = kolkataDateTimeToIso(date, endTime24)

    setErrors({})
    setFormError(null)
    savingRef.current = true
    setSaving(true)

    try {
      // Pre-flight overlap check on scheduled appointments
      let overlapReq = supabase
        .from("appointments")
        .select("id, start_at, end_at, patients(full_name)")
        .eq("status", "scheduled")
        .lt("start_at", endIso)
        .gt("end_at", startIso)

      if (editingAppointment) {
        overlapReq = overlapReq.neq("id", editingAppointment.id)
      }

      const { data: conflicts, error: overlapErr } = await overlapReq
      if (overlapErr) {
        setFormError(overlapErr.message)
        return
      }

      if (conflicts && conflicts.length > 0) {
        const first = conflicts[0] as {
          start_at: string
          patients: { full_name: string } | { full_name: string }[] | null
        }
        const pName = Array.isArray(first.patients)
          ? first.patients[0]?.full_name
          : first.patients?.full_name
        const conflictTime = isoToKolkataParts(first.start_at).timeLabel
        setFormError(
          `Time slot overlaps with ${pName ?? "another patient"} at ${conflictTime}.`
        )
        return
      }

      const payload = {
        patient_id: selectedPatient!.id,
        start_at: startIso,
        end_at: endIso,
        status: "scheduled",
        reason: reason.trim() || null,
        notes: notes.trim() || null,
      }

      const result = editingAppointment
        ? await supabase
            .from("appointments")
            .update(payload)
            .eq("id", editingAppointment.id)
            .eq("status", "scheduled")
            .select("id")
            .maybeSingle()
        : await supabase.from("appointments").insert(payload).select("id").maybeSingle()

      if (result.error) {
        if (result.error.code === "23P01") {
          setFormError(
            `This time slot (${formatTime12h(time24)}) is already booked. Choose another time.`
          )
        } else {
          setFormError(result.error.message)
        }
        return
      }
      if (!result.data) {
        setFormError("This appointment is no longer scheduled. Close and reopen it to see the latest details.")
        return
      }

      toast.success(
        editingAppointment ? "Appointment updated." : "Appointment added."
      )
      onSaved()
      onOpenChange(false)
    } catch {
      setFormError("Could not save the appointment. Check your connection and try again.")
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleCancelAppointment = async () => {
    if (!supabase || !editingAppointment || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      const { data, error } = await supabase
        .from("appointments")
        .update({ status: "cancelled" })
        .eq("id", editingAppointment.id)
        .eq("status", "scheduled")
        .select("id")
        .maybeSingle()
      if (error) {
        setFormError(error.message)
        return
      }
      if (!data) {
        setFormError("This appointment is no longer scheduled. Close and reopen it to see the latest details.")
        return
      }
      toast.success("Appointment cancelled.")
      onSaved()
      onOpenChange(false)
    } catch {
      setFormError("Could not cancel the appointment. Check your connection and try again.")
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
          <form onSubmit={handleSave} className="flex flex-col gap-4" noValidate>
            {formError && (
              <Alert variant="destructive">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <FieldGroup className="gap-4">
              <Field data-invalid={Boolean(errors.patient) || undefined}>
                <FieldLabel htmlFor="appt-patient">Patient</FieldLabel>
                <DashboardPopover open={patientOpen} onOpenChange={setPatientOpen}>
                  <DashboardPopoverTrigger asChild>
                    <DashboardButton
                      id="appt-patient"
                      variant="secondary"
                      size="md"
                      role="combobox"
                      aria-expanded={patientOpen}
                      aria-invalid={Boolean(errors.patient)}
                      className="h-10 w-full justify-between font-normal"
                    >
                      {selectedPatient ? (
                        <span className="truncate">
                          {selectedPatient.full_name} ({selectedPatient.op_number})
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
                                    : "opacity-0"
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
                {selectedPatient && (() => {
                  const email = selectedPatient.email?.trim() ?? ""
                  const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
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
                        Patient email is invalid; appointment will save without a calendar invitation.
                      </p>
                    )
                  }
                  return (
                    <p className="text-xs text-muted-foreground">
                      No patient email on file; appointment will save without a calendar invitation.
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
                className="h-10 tabular-nums"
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
                className="h-10 tabular-nums"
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
                className="h-10 tabular-nums"
              />
              {errors.endTime24 && <FieldError>{errors.endTime24}</FieldError>}
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="appt-reason">Reason for visit (optional)</FieldLabel>
            <Input
              id="appt-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="For example, tooth pain or follow-up"
              className="h-10"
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
              className="text-(--obsidian-dashboard-shell-danger)"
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
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Close
            </DashboardButton>
            <DashboardButton
              type="submit"
              variant="primary"
              size="md"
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
