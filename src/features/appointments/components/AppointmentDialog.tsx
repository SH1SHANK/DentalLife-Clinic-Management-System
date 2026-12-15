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
import { useModEnterSubmit } from "@/shared/lib/keyboard"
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

export interface SavedAppointmentInfo {
  appointmentId: string | null
  /** Kolkata date (yyyy-MM-dd) the appointment now starts on. */
  date: string
  invitationFailed: boolean
  wasEditing: boolean
  /** True when an edit actually changed the scheduled date/times. */
  timeChanged: boolean
  kind: "save" | "cancel"
}

interface FormSnapshot {
  patientId: string | null
  date: string
  time24: string
  endTime24: string
  reason: string
  notes: string
}

interface AppointmentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialDate?: string
  initialTime?: string
  /** Create-only end-time prefill (drag-create); ignored when editing. */
  initialEndTime?: string
  prefillPatient?: AppointmentPatientOption | null
  editingAppointment?: EditableAppointment | null
  onSaved: (saved: SavedAppointmentInfo) => void
  /**
   * Hosts that own post-save feedback (Calendar landing highlight/toast)
   * pass this so the dialog does not double-toast. Other hosts keep the
   * dialog's own success toast.
   */
  suppressSuccessToast?: boolean
}

export function AppointmentDialog({
  open,
  onOpenChange,
  initialDate,
  initialTime,
  initialEndTime,
  prefillPatient,
  editingAppointment,
  onSaved,
  suppressSuccessToast = false,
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
  const [showDiscardConfirm, setShowDiscardConfirm] = React.useState(false)
  const [initialSnapshot, setInitialSnapshot] =
    React.useState<FormSnapshot | null>(null)
  const keepEditingRef = React.useRef<HTMLButtonElement>(null)
  // Dirty-protection bookkeeping: the snapshot captured when this dialog
  // session opened, plus refs so close interception (including a parent
  // flipping `open` to false) can read current values synchronously.
  const dirtyRef = React.useRef(false)
  const justSavedRef = React.useRef(false)
  const allowCloseRef = React.useRef(false)
  const guardReopenRef = React.useRef(false)
  const prevOpenRef = React.useRef(false)

  // Dialog mount initialization from props (controlled dialog; keyed remount avoided).
  // The initialized values also become the dirty-check snapshot for this
  // session. A guard reopen (parent tried to close a dirty form) skips
  // re-initialization so the user's edits survive the flip.
  React.useEffect(() => {
    if (!open) return
    if (guardReopenRef.current) {
      guardReopenRef.current = false
      return
    }
    setErrors({})
    setFormError(null)
    setShowDiscardConfirm(false)
    justSavedRef.current = false
    allowCloseRef.current = false
    let nextSnapshot: FormSnapshot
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
      nextSnapshot = {
        patientId: editingAppointment.patient_id,
        date: startParts.date,
        time24: startParts.time24,
        endTime24: endParts.time24,
        reason: editingAppointment.reason ?? "",
        notes: editingAppointment.notes ?? "",
      }
    } else {
      const startTime = initialTime ?? "10:00"
      const startMinutes = parseTimeToMinutes(startTime)
      const nextDate = initialDate ?? getTodayInKolkata()
      const initialEndMinutes = initialEndTime
        ? parseTimeToMinutes(initialEndTime)
        : Number.NaN
      const nextEndTime =
        Number.isFinite(initialEndMinutes) && initialEndMinutes > startMinutes
          ? initialEndTime!
          : minutesToTime24(startMinutes + 30)
      setSelectedPatient(prefillPatient ?? null)
      setDate(nextDate)
      setTime24(startTime)
      setEndTime24(nextEndTime)
      setReason("")
      setNotes("")
      nextSnapshot = {
        patientId: prefillPatient?.id ?? null,
        date: nextDate,
        time24: startTime,
        endTime24: nextEndTime,
        reason: "",
        notes: "",
      }
    }
    setInitialSnapshot(nextSnapshot)
  }, [open, editingAppointment, initialDate, initialTime, initialEndTime, prefillPatient])

  const currentSnapshot: FormSnapshot = {
    patientId: selectedPatient?.id ?? null,
    date,
    time24,
    endTime24,
    reason,
    notes,
  }
  const isDirty =
    initialSnapshot !== null &&
    (initialSnapshot.patientId !== currentSnapshot.patientId ||
      initialSnapshot.date !== currentSnapshot.date ||
      initialSnapshot.time24 !== currentSnapshot.time24 ||
      initialSnapshot.endTime24 !== currentSnapshot.endTime24 ||
      initialSnapshot.reason.trim() !== currentSnapshot.reason.trim() ||
      initialSnapshot.notes.trim() !== currentSnapshot.notes.trim())

  // Keep the ref current for the parent-flip effect below (declared after
  // this one, so it reads the value from the same commit).
  React.useEffect(() => {
    dirtyRef.current = isDirty
  })

  // Parent-driven closure: if `open` flips true -> false while the form is
  // dirty (and not just saved / discard-confirmed / mid-save), reopen and
  // show the discard confirmation. prevOpenRef + guardReopenRef fence this
  // to one reopen per flip so it cannot loop against a parent.
  React.useEffect(() => {
    const wasOpen = prevOpenRef.current
    prevOpenRef.current = open
    if (!wasOpen || open) return
    if (
      dirtyRef.current &&
      !justSavedRef.current &&
      !allowCloseRef.current &&
      !savingRef.current
    ) {
      guardReopenRef.current = true
      setShowDiscardConfirm(true)
      onOpenChange(true)
    } else {
      setShowDiscardConfirm(false)
      justSavedRef.current = false
      allowCloseRef.current = false
    }
  }, [open, onOpenChange])

  React.useEffect(() => {
    if (showDiscardConfirm) keepEditingRef.current?.focus()
  }, [showDiscardConfirm])

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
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

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPatientSearch(patientSearch)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [patientSearch])

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault()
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

      if (!suppressSuccessToast) {
        if (result.invitationFailed) {
          notifyError("Appointment saved. Open it in Calendar to retry the invitation.")
        } else {
          notifySuccess(editingAppointment ? "Appointment updated." : "Appointment added.")
        }
      }
      justSavedRef.current = true
      onSaved({
        appointmentId: result.appointmentId ?? editingAppointment?.id ?? null,
        date,
        invitationFailed: result.invitationFailed,
        wasEditing: Boolean(editingAppointment),
        timeChanged: editingAppointment
          ? date !== isoToKolkataParts(editingAppointment.start_at).date ||
            time24 !== isoToKolkataParts(editingAppointment.start_at).time24 ||
            endTime24 !== isoToKolkataParts(editingAppointment.end_at).time24
          : false,
        kind: "save",
      })
      onOpenChange(false)
    } catch {
      // A thrown error here is an uncertain outcome (the write may have
      // committed before the connection failed), unlike the definitive
      // rejections returned above. Refresh the calendar so the user can
      // check before any retry/rebooking — never auto-resubmit.
      void queryClient.invalidateQueries({ queryKey: appointmentsKeys.all(identity) })
      setFormError(
        "Connection lost before this save could be confirmed. The appointment may already have been saved — check the Calendar before rebooking or trying again.",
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
      justSavedRef.current = true
      onSaved({
        appointmentId: editingAppointment.id,
        date: isoToKolkataParts(editingAppointment.start_at).date,
        invitationFailed: result.invitationFailed,
        wasEditing: true,
        timeChanged: false,
        kind: "cancel",
      })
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

  useModEnterSubmit(open && !saving, () => {
    void handleSave()
  })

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
      <Dialog open={open} onOpenChange={handleOpenChange}>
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

            {showDiscardConfirm && (
              <div
                role="alertdialog"
                aria-labelledby="appt-discard-title"
                aria-describedby="appt-discard-desc"
                className="rounded-md border border-warning/50 bg-warning-soft/60 px-3 py-3"
              >
                <p id="appt-discard-title" className="text-sm font-semibold">
                  Discard changes?
                </p>
                <p id="appt-discard-desc" className="mt-1 text-sm text-text-muted">
                  You have unsaved changes in this appointment. Closing now
                  will lose them.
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
                    className="text-(--shell-danger)"
                    onClick={confirmDiscard}
                  >
                    Discard
                  </Button>
                </div>
              </div>
            )}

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
                  onClick={() => handleOpenChange(false)}
                  disabled={saving}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="h-10 px-4"
                  loading={saving}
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
