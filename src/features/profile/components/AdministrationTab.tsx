import * as React from "react"
import {
  Check,
  CheckCircle2,
  Copy,
  Globe,
  ShieldCheck,
  Users,
} from "lucide-react"
import { Link } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { isValidPhoneNumber, type CountryCode } from "libphonenumber-js/min"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { useAuth } from "@/features/auth"
import {
  getFileCleanupStatus,
  getGoogleCalendarStatus,
  loadClinicSettings,
  settingsKeys,
  settingsPolicy,
  updateClinicSettings,
  type ClinicSettings,
} from "@/features/settings"
import { InternationalPhoneInput } from "@/features/patients"
import { getCountryForPhone } from "@/shared/lib/phone"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Field, FieldError, FieldLabel } from "@/shared/ui/primitives/field"
import { Input } from "@/shared/ui/primitives/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/primitives/select"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { CLINIC_TIMEZONE, formatKolkataDateTime } from "@/shared/lib/date"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import { isSupabaseConfigured, sentryConfig } from "@/shared/config/env"
import {
  getSentryDiagnostics,
  sendSentryTestEvent,
} from "../api/sentry-diagnostics"
import { cn } from "@/shared/lib/utils"
import {
  SettingsCard,
  SettingsDisclosure,
  SettingsGroup,
  SettingsRow,
  SettingsSwitch,
} from "./SettingsRow"

function ValueRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <SettingsRow title={label}>
      <span className="text-sm font-medium tabular-nums">{children}</span>
    </SettingsRow>
  )
}

const WEEKDAYS: { day: number; short: string; long: string }[] = [
  { day: 1, short: "Mon", long: "Monday" },
  { day: 2, short: "Tue", long: "Tuesday" },
  { day: 3, short: "Wed", long: "Wednesday" },
  { day: 4, short: "Thu", long: "Thursday" },
  { day: 5, short: "Fri", long: "Friday" },
  { day: 6, short: "Sat", long: "Saturday" },
  { day: 7, short: "Sun", long: "Sunday" },
]

const INTERVALS = [5, 10, 15, 20, 30, 60]

/**
 * Clinic administration: database-backed clinic settings editable by
 * administrators (admin / super_admin; enforced again server-side by the
 * update RPC, which also audit-logs every change). Allowed settings are
 * clinic identity/contact, opening & closing hours, working days,
 * scheduling interval and the out-of-hours booking rule. Timezone, OP
 * numbering and integration credentials stay deployment-level by design.
 */
export function AdministrationTab() {
  const { state: authState, userId, can } = useAuth()
  const canEdit = can("settings.manage")
  const queryClient = useQueryClient()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const role = authState.status === "ready" ? authState.access.role : "staff"

  const statusQuery = useQuery({
    queryKey: settingsKeys.googleCalendar(identity, userId ?? "anonymous"),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return getGoogleCalendarStatus()
    },
    enabled: authState.status === "ready",
    ...settingsPolicy,
  })
  const cleanupQuery = useQuery({
    queryKey: [...settingsKeys.all(identity), "file-cleanup"],
    queryFn: getFileCleanupStatus,
    enabled: authState.status === "ready",
    staleTime: 60_000,
  })
  const clinicQuery = useQuery({
    queryKey: settingsKeys.clinic(identity),
    queryFn: () => {
      if (!isSupabaseConfigured) throw new Error("Supabase is not configured.")
      return loadClinicSettings()
    },
    enabled: authState.status === "ready",
    ...settingsPolicy,
  })
  const saved: ClinicSettings | null = clinicQuery.data ?? null

  const [clinicName, setClinicName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [phoneCountry, setPhoneCountry] = React.useState<CountryCode>("IN")
  const [openingTime, setOpeningTime] = React.useState("09:00")
  const [closingTime, setClosingTime] = React.useState("20:00")
  const [workingDays, setWorkingDays] = React.useState<number[]>([1, 2, 3, 4, 5, 6])
  const [interval, setInterval] = React.useState("15")
  const [allowOutOfHours, setAllowOutOfHours] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [justSaved, setJustSaved] = React.useState(false)
  const seededKeyRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!saved) return
    const seedKey = JSON.stringify(saved)
    if (seededKeyRef.current === seedKey) return
    seededKeyRef.current = seedKey
    setClinicName(saved.clinicName)
    setEmail(saved.email ?? "")
    setPhone(saved.phone ?? "")
    setPhoneCountry(getCountryForPhone(saved.phone ?? "", "IN"))
    setOpeningTime(saved.openingTime)
    setClosingTime(saved.closingTime)
    setWorkingDays(saved.workingDays)
    setInterval(String(saved.slotIntervalMinutes))
    setAllowOutOfHours(saved.allowOutOfHours)
  }, [saved])

  const phoneError =
    phone !== "" && !isValidPhoneNumber(phone)
      ? "Enter a valid phone number."
      : null
  const nameError =
    clinicName.trim().length === 0
      ? "Enter the clinic name."
      : clinicName.trim().length > 80
        ? "Keep the clinic name within 80 characters."
        : null
  const emailError =
    email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? "Enter a valid email or leave it blank."
      : null
  const hoursError =
    openingTime && closingTime && closingTime <= openingTime
      ? "Closing time must be after opening time."
      : null
  const daysError = workingDays.length === 0 ? "Select at least one working day." : null
  const formError = nameError ?? emailError ?? phoneError ?? hoursError ?? daysError

  const dirty =
    saved !== null &&
    (clinicName.trim() !== saved.clinicName ||
      (email.trim() || null) !== saved.email ||
      (phone || null) !== saved.phone ||
      openingTime !== saved.openingTime ||
      closingTime !== saved.closingTime ||
      JSON.stringify([...workingDays].sort((a, b) => a - b)) !==
        JSON.stringify(saved.workingDays) ||
      Number(interval) !== saved.slotIntervalMinutes ||
      allowOutOfHours !== saved.allowOutOfHours)

  const toggleDay = (day: number) => {
    setWorkingDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b),
    )
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit || saving || formError || !dirty) return
    setSaving(true)
    setSaveError(null)
    try {
      const result = await updateClinicSettings({
        clinicName: clinicName.trim(),
        email: email.trim() || null,
        phone: phone || null,
        openingTime,
        closingTime,
        workingDays: [...workingDays].sort((a, b) => a - b),
        slotIntervalMinutes: Number(interval),
        allowOutOfHours,
      })
      queryClient.setQueryData(settingsKeys.clinic(identity), result)
      seededKeyRef.current = JSON.stringify(result)
      setJustSaved(true)
      window.setTimeout(() => setJustSaved(false), 2200)
      notifySuccess("Clinic settings saved. They now apply across DentalLife.")
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Could not save clinic settings. Please try again."
      setSaveError(message)
      notifyError(message)
    } finally {
      setSaving(false)
    }
  }

  const connection = statusQuery.data ?? null
  const [sentryStatus, setSentryStatus] = React.useState<{
    configured: boolean
    initialized: boolean
  } | null>(null)
  const [sendingTestEvent, setSendingTestEvent] = React.useState(false)
  const [testEventResult, setTestEventResult] = React.useState("")

  React.useEffect(() => {
    let cancelled = false
    void getSentryDiagnostics()
      .then((s) => {
        if (!cancelled) setSentryStatus(s)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const platform =
    typeof navigator !== "undefined"
      ? /iphone|ipad|ipod/i.test(navigator.userAgent)
        ? "iOS"
        : /android/i.test(navigator.userAgent)
          ? "Android"
          : "Desktop"
      : "Unknown"

  const copyDiagnostics = () => {
    const lines = [
      "DentalLife diagnostics (sanitised)",
      `Environment: ${import.meta.env.MODE}`,
      `Platform: ${platform}`,
      `Google Calendar: ${statusQuery.isPending ? "checking" : connection?.connected ? "connected" : (connection?.state ?? "not connected")}`,
      `Error reporting: ${sentryStatus === null ? "checking" : !sentryStatus.configured ? "not configured" : sentryStatus.initialized ? "active" : "configured, not initialised"} (release: ${sentryConfig.release ?? "not set"})`,
      `File cleanup sweep: ${cleanupQuery.data ? `${cleanupQuery.data.active ? "active" : "paused"}${cleanupQuery.data.lastRunAt ? `, last ran ${cleanupQuery.data.lastRunAt}` : ""}` : "not scheduled"} (last status: ${cleanupQuery.data?.lastStatus ?? "unknown"})`,
      `Passkeys in this browser: ${typeof window !== "undefined" && "PublicKeyCredential" in window ? "supported" : "not supported"}`,
    ]
    void navigator.clipboard?.writeText(lines.join("\n")).then(() => notifySuccess("Diagnostic summary copied."))
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="flex items-start gap-2 text-[13px] leading-relaxed text-text-muted">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-hover" />
        <span>
          Clinic-wide configuration — changes here apply to everyone at DentalLife and are recorded
          in the audit log. You are signed in as{" "}
          <strong className="text-text">{formatRoleLabel(role)}</strong>; sensitive operations
          remain enforced by the backend.
        </span>
      </p>

      <form onSubmit={handleSave} noValidate>
        <SettingsGroup
          title="Clinic settings"
          description="Identity, contact details and scheduling rules used by Calendar, booking and Today. Existing appointments are never rewritten when these change."
          footer={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {dirty && !saving && (
                <span className="mr-auto flex items-center gap-1.5 text-xs text-text-muted">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
                  Unsaved changes
                </span>
              )}
              {saveError && (
                <p role="alert" className="mr-auto max-w-md text-xs font-medium text-danger-text">
                  {saveError}
                </p>
              )}
              <Button
                type="submit"
                size="sm"
                disabled={!canEdit || !dirty || saving || Boolean(formError) || clinicQuery.isPending}
              >
                {saving ? (
                  <>
                    <Spinner aria-hidden="true" /> Saving…
                  </>
                ) : justSaved ? (
                  <>
                    <Check aria-hidden="true" /> Saved
                  </>
                ) : (
                  "Save clinic settings"
                )}
              </Button>
            </div>
          }
        >
          {clinicQuery.isPending ? (
            <div className="flex items-center gap-2 py-4 text-sm text-text-muted">
              <Spinner aria-hidden="true" /> Loading clinic settings…
            </div>
          ) : clinicQuery.isError && !saved ? (
            <div className="py-3">
              <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  <span>Could not load clinic settings.</span>
                  <Button type="button" variant="secondary" size="sm" onClick={() => void clinicQuery.refetch()}>
                    Try again
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <>
              <div className="grid gap-4 py-3 sm:grid-cols-2">
                <Field data-invalid={nameError ? true : undefined}>
                  <FieldLabel htmlFor="clinic-name">Clinic display name</FieldLabel>
                  <Input
                    id="clinic-name"
                    value={clinicName}
                    disabled={!canEdit || saving}
                    onChange={(e) => setClinicName(e.target.value)}
                    aria-invalid={nameError ? true : undefined}
                    aria-describedby={nameError ? "clinic-name-error" : undefined}
                    maxLength={80}
                  />
                  {nameError && (
                    <p id="clinic-name-error" role="alert" className="text-xs text-danger">
                      {nameError}
                    </p>
                  )}
                </Field>
                <Field data-invalid={emailError ? true : undefined}>
                  <FieldLabel htmlFor="clinic-email">Clinic email (optional)</FieldLabel>
                  <Input
                    id="clinic-email"
                    type="email"
                    value={email}
                    disabled={!canEdit || saving}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="clinic@example.com"
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? "clinic-email-error" : undefined}
                    autoComplete="email"
                  />
                  {emailError && (
                    <p id="clinic-email-error" role="alert" className="text-xs text-danger">
                      {emailError}
                    </p>
                  )}
                </Field>
                <Field data-invalid={phoneError ? true : undefined}>
                  <FieldLabel htmlFor="clinic-phone">Clinic phone (optional)</FieldLabel>
                  <InternationalPhoneInput
                    id="clinic-phone"
                    name="clinic-phone"
                    value={phone}
                    country={phoneCountry}
                    onChange={setPhone}
                    onCountryChange={setPhoneCountry}
                    invalid={Boolean(phoneError)}
                    describedBy={phoneError ? "clinic-phone-error" : undefined}
                  />
                  {phoneError && <FieldError id="clinic-phone-error">{phoneError}</FieldError>}
                </Field>
                <div className="flex items-end pb-0.5">
                  <p className="text-[13px] leading-relaxed text-text-muted">
                    Scheduling timezone is fixed to{" "}
                    <span className="font-medium text-text">{CLINIC_TIMEZONE}</span>. Appointments
                    are stored in UTC and always displayed in clinic time.
                  </p>
                </div>
              </div>

              <div className="py-3">
                <p className="text-sm font-medium text-text">Scheduling</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <Field data-invalid={hoursError ? true : undefined}>
                    <FieldLabel htmlFor="clinic-opening">Opening time</FieldLabel>
                    <Input
                      id="clinic-opening"
                      type="time"
                      value={openingTime}
                      disabled={!canEdit || saving}
                      onChange={(e) => setOpeningTime(e.target.value)}
                      aria-invalid={hoursError ? true : undefined}
                      className="tabular-nums"
                    />
                  </Field>
                  <Field data-invalid={hoursError ? true : undefined}>
                    <FieldLabel htmlFor="clinic-closing">Closing time</FieldLabel>
                    <Input
                      id="clinic-closing"
                      type="time"
                      value={closingTime}
                      disabled={!canEdit || saving}
                      onChange={(e) => setClosingTime(e.target.value)}
                      aria-invalid={hoursError ? true : undefined}
                      aria-describedby={hoursError ? "clinic-hours-error" : undefined}
                      className="tabular-nums"
                    />
                    {hoursError && (
                      <p id="clinic-hours-error" role="alert" className="text-xs text-danger">
                        {hoursError}
                      </p>
                    )}
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="clinic-interval">Scheduling interval</FieldLabel>
                    <Select
                      value={interval}
                      disabled={!canEdit || saving}
                      onValueChange={setInterval}
                    >
                      <SelectTrigger id="clinic-interval" aria-label="Scheduling interval" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INTERVALS.map((minutes) => (
                          <SelectItem key={minutes} value={String(minutes)}>
                            {minutes} minutes
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="mt-4">
                  <p id="clinic-working-days-label" className="text-sm font-medium text-text">
                    Working days
                  </p>
                  <div
                    className="mt-2 flex flex-wrap gap-1.5"
                    role="group"
                    aria-labelledby="clinic-working-days-label"
                  >
                    {WEEKDAYS.map(({ day, short, long }) => {
                      const active = workingDays.includes(day)
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={active}
                          aria-label={long}
                          disabled={!canEdit || saving}
                          onClick={() => toggleDay(day)}
                          className={cn(
                            "min-h-9 min-w-11 rounded-lg border px-2.5 text-[13px] font-medium transition-colors duration-150 ease-[var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-45",
                            active
                              ? "border-transparent bg-primary text-on-primary"
                              : "border-border-standard bg-surface text-text-muted hover:border-border-strong hover:text-text",
                          )}
                        >
                          {short}
                        </button>
                      )
                    })}
                  </div>
                  {daysError && (
                    <p role="alert" className="mt-1.5 text-xs text-danger">
                      {daysError}
                    </p>
                  )}
                </div>

                <SettingsRow
                  title="Allow out-of-hours booking"
                  description="When off, new appointments must start and end within opening hours. When on, any time of day can be booked."
                  className="mt-2"
                >
                  <SettingsSwitch
                    checked={allowOutOfHours}
                    onCheckedChange={setAllowOutOfHours}
                    label="Allow out-of-hours booking"
                    disabled={!canEdit || saving}
                  />
                </SettingsRow>
                <p className="text-[13px] leading-relaxed text-text-muted">
                  Changing hours, working days or intervals affects new and edited bookings only —
                  existing appointments and clinical records are never rewritten.
                </p>
              </div>
            </>
          )}
        </SettingsGroup>
      </form>

      <SettingsGroup title="Patient registration">
        <ValueRow label="OP number">Entered at registration</ValueRow>
        <ValueRow label="Uniqueness">Enforced (case-insensitive)</ValueRow>
        <ValueRow label="Existing numbers">Never renumbered automatically</ValueRow>
        <SettingsDisclosure title="How OP numbers work" description="Uniqueness and numbering behaviour.">
          <p className="text-sm leading-relaxed text-text-muted">
            OP numbers are free-form references recorded by staff and validated by the database
            (1–40 characters, unique case-insensitively). There is no automatic generation rule to
            configure here; any future generation scheme must be concurrency-safe on the server
            before it can be exposed, and existing numbers are never renumbered.
          </p>
        </SettingsDisclosure>
      </SettingsGroup>

      <SettingsCard
        icon={Globe}
        tint="blue"
        title="Google Calendar"
        description="Appointment invitations sent from the clinic calendar."
        headerAction={
          !statusQuery.isPending ? (
            connection?.connected ? (
              <Badge variant="success">
                <CheckCircle2 aria-hidden="true" /> Connected
              </Badge>
            ) : (
              <Badge variant="secondary">Not connected</Badge>
            )
          ) : undefined
        }
      >
        {statusQuery.isError && !statusQuery.data && (
          <Alert variant="destructive">
            <AlertDescription>Could not load Google Calendar connection status.</AlertDescription>
          </Alert>
        )}
        {statusQuery.isPending ? (
          <div className="flex items-center gap-2 py-3 text-sm text-text-muted">
            <Spinner aria-hidden="true" /> Loading connection status…
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-text-muted">
            {connection?.connected
              ? "Connected through a fixed backend connection. When an appointment is saved, Google can email the patient an invitation from the clinic calendar. DentalLife remains the source of truth, and a Google acceptance does not confirm email delivery."
              : "Appointment invitations are not configured. DentalLife remains the source of truth for appointments; connecting Google Calendar is a deployment-level backend configuration, not an in-browser action."}
          </p>
        )}
        <p className="mt-3 border-t border-border-subtle pt-3 text-[13px] leading-relaxed text-text-muted">
          Connection credentials never enter the browser. There is intentionally no connect or
          disconnect button here — reconnecting is done by clinic administrators through secure
          deployment configuration.
        </p>
      </SettingsCard>

      <SettingsGroup title="Access & security" description="Staff accounts and permissions are managed in Team & Access.">
        <SettingsRow icon={Users} tint="blue" title="Team members & roles" description="Invite staff, review access requests, and manage roles and account access.">
          <Button asChild variant="outline" size="sm">
            <Link to="/team">Manage team access</Link>
          </Button>
        </SettingsRow>
        <SettingsRow icon={ShieldCheck} tint="indigo" title="Your administrative role" description="Permissions are enforced by the backend on every request.">
          <span className="text-sm font-medium">{formatRoleLabel(role)}</span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Clinical data & audit">
        <p className="py-2 text-sm leading-relaxed text-text-muted">
          Clinical records carry a full amendment history inside each patient record, and
          administrative events — including every clinic settings change, with previous and new
          values — are recorded by the backend. Audit records are read-only and are never edited
          or deleted from this interface.
        </p>
      </SettingsGroup>

      <section aria-label="System details" className="rounded-xl border border-border bg-surface">
        <SettingsDisclosure title="System details" description="Sanitised application state — no credentials or account identifiers.">
          <dl className="divide-y divide-border-subtle">
            <ValueRow label="Application">DentalLife Clinic Management</ValueRow>
            <ValueRow label="Environment">
              {import.meta.env.MODE === "production" ? "Production" : "Development"}
            </ValueRow>
            <ValueRow label="Google Calendar integration">
              {statusQuery.isPending
                ? "Checking…"
                : connection?.connected
                  ? "Connected"
                  : connection?.state === "needs_reauth"
                    ? "Needs reconnecting"
                    : connection?.state === "degraded"
                      ? "Connection problem"
                      : "Not connected"}
            </ValueRow>
            <ValueRow label="Error reporting">
              {sentryStatus === null
                ? "Checking…"
                : !sentryStatus.configured
                  ? "Not configured"
                  : sentryStatus.initialized
                    ? "Active"
                    : "Configured (not initialised)"}
            </ValueRow>
            <ValueRow label="File cleanup sweep">
              {cleanupQuery.isPending
                ? "Checking…"
                : !cleanupQuery.data
                  ? "Not scheduled"
                  : `${cleanupQuery.data.active ? "Active" : "Paused"}${
                      cleanupQuery.data.lastRunAt
                        ? ` · last ran ${formatKolkataDateTime(cleanupQuery.data.lastRunAt)} (${cleanupQuery.data.lastStatus ?? "unknown"})`
                        : " · not run yet"
                    }`}
            </ValueRow>
            <ValueRow label="Reporting release">
              {sentryConfig.release ?? "Not set"}
            </ValueRow>
            <ValueRow label="This browser">{platform}</ValueRow>
          </dl>
          <div className="pt-3">
            <Button type="button" variant="outline" size="sm" onClick={copyDiagnostics}>
              <Copy aria-hidden="true" /> Copy diagnostic summary
            </Button>
            <span className="ml-3 text-xs text-text-muted">
              Environment, platform and capability states only.
            </span>
            <div className="flex flex-wrap items-center gap-3 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!sentryStatus?.initialized || sendingTestEvent}
                onClick={() => {
                  setSendingTestEvent(true)
                  setTestEventResult("")
                  void sendSentryTestEvent()
                    .then((sent) =>
                      setTestEventResult(
                        sent
                          ? "Test event sent — it should appear in Sentry within a minute. No patient or account data is included."
                          : "Reporting is not initialised on this device.",
                      ),
                    )
                    .catch(() =>
                      setTestEventResult("Could not send the test event."),
                    )
                    .finally(() => setSendingTestEvent(false))
                }}
              >
                Send test event
              </Button>
              {sendingTestEvent ? <Spinner /> : null}
              {testEventResult ? (
                <span role="status" className="text-xs text-text-muted">
                  {testEventResult}
                </span>
              ) : null}
            </div>
          </div>
        </SettingsDisclosure>
      </section>
    </div>
  )
}
