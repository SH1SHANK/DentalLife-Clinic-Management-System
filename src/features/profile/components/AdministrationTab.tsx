import * as React from "react"
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Copy,
  Globe,
  HeartPulse,
  Info,
  Settings2,
  ShieldCheck,
  Users,
} from "lucide-react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { useAuth } from "@/features/auth"
import { getGoogleCalendarStatus, settingsKeys, settingsPolicy } from "@/features/settings"
import { notifySuccess } from "@/shared/lib/toast"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { Spinner } from "@/shared/ui/primitives/spinner"
import {
  CLINIC_TIMEZONE,
  OPD_END_HOUR,
  OPD_START_HOUR,
  SLOT_GRANULARITY_MINUTES,
  formatMinutes12h,
} from "@/shared/lib/date"
import { formatRoleLabel } from "@/shared/lib/clinic-role"
import { isSupabaseConfigured } from "@/shared/config/env"
import { SettingsCard } from "./SettingsRow"

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-1.5">
      <dt className="shrink-0 text-sm text-text-muted">{label}</dt>
      <dd className="text-right text-sm font-medium">{children}</dd>
    </div>
  )
}

/**
 * Clinic-wide administration (Profile V3). Everything shown here is real,
 * current configuration: single-clinic deployment constants, the fixed
 * Google Calendar backend connection, role definitions and capability
 * state. Nothing editable is simulated — clinic configuration is changed
 * through deployment/backend processes, not this browser.
 */
export function AdministrationTab() {
  const { state: authState, userId } = useAuth()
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
  const connection = statusQuery.data ?? null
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
      `Google Calendar: ${statusQuery.isPending ? "checking" : connection?.connected ? "connected" : "not connected"}`,
      `Passkeys in this browser: ${typeof window !== "undefined" && "PublicKeyCredential" in window ? "supported" : "not supported"}`,
    ]
    void navigator.clipboard?.writeText(lines.join("\n")).then(() => notifySuccess("Diagnostic summary copied."))
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary-soft px-5 py-4 dark:border-primary/40">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-hover ring-1 ring-primary/25">
          <ShieldCheck className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h3 className="font-heading text-[15px] leading-5 font-semibold">Clinic administration</h3>
          <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
            These settings are clinic-wide and apply to everyone at DentalLife — unlike the other
            Profile tabs, which only affect your own account. You are signed in as{" "}
            <strong className="text-text">{formatRoleLabel(role)}</strong>. Sensitive operations
            remain enforced by the backend; this tab never grants permissions by itself.
          </p>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <SettingsCard icon={Info} tint="blue" title="Clinic information" description="Fixed for this single-clinic deployment.">
          <dl className="divide-y divide-border-subtle">
            <InfoRow label="Clinic display name">DentalLife</InfoRow>
            <InfoRow label="Deployment">Single clinic</InfoRow>
            <InfoRow label="Scheduling timezone">{CLINIC_TIMEZONE} (clinic-wide)</InfoRow>
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            Clinic identity and timezone are deployment configuration. Appointment timestamps are
            stored in UTC and always displayed in the clinic timezone; changing timezone is a
            deployment change, never a browser preference.
          </p>
        </SettingsCard>

        <SettingsCard icon={CalendarDays} tint="indigo" title="Scheduling configuration" description="Current clinic-wide defaults used by Calendar and booking.">
          <dl className="divide-y divide-border-subtle">
            <InfoRow label="Opening time">{formatMinutes12h(OPD_START_HOUR * 60)}</InfoRow>
            <InfoRow label="Closing time">{formatMinutes12h(OPD_END_HOUR * 60)}</InfoRow>
            <InfoRow label="Scheduling interval">{SLOT_GRANULARITY_MINUTES} minutes</InfoRow>
            <InfoRow label="Out-of-hours appointments">Allowed (not restricted)</InfoRow>
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            These are the defaults the booking grid and appointment dialog are built around.
            Existing appointments are never rewritten when defaults change.
          </p>
        </SettingsCard>

        <SettingsCard icon={Users} tint="teal" title="Patient registration" description="How patient identifiers work today.">
          <dl className="divide-y divide-border-subtle">
            <InfoRow label="OP number">Entered at registration</InfoRow>
            <InfoRow label="Uniqueness">Enforced (case-insensitive)</InfoRow>
            <InfoRow label="Existing numbers">Never renumbered automatically</InfoRow>
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            OP numbers are free-form references recorded by staff and validated by the database.
            There is no automatic generation rule to configure here; any future generation scheme
            must be concurrency-safe on the server before it can be exposed.
          </p>
        </SettingsCard>

        <SettingsCard
          icon={Globe}
          tint="blue"
          title="Integrations — Google Calendar"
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
                ? "The clinic calendar is connected through a fixed backend connection. When an appointment is saved, Google can email the patient an invitation from that calendar. DentalLife remains the source of truth for appointments, and a Google acceptance does not confirm email delivery."
                : "Appointment invitations are not configured. DentalLife remains the source of truth for appointments; connecting Google Calendar is a deployment-level backend configuration, not an in-browser action."}
            </p>
          )}
          <p className="mt-3 border-t border-border-subtle pt-3 text-[13px] leading-relaxed text-text-muted">
            Connection credentials never enter the browser. There is intentionally no connect or
            disconnect button here — reconnecting is done by clinic administrators through the
            deployment&apos;s secure configuration.
          </p>
        </SettingsCard>

        <SettingsCard icon={ShieldCheck} tint="indigo" title="Access & security" description="Who can do what. Enforced by the backend on every request.">
          <dl className="divide-y divide-border-subtle text-sm">
            <div className="py-2">
              <dt className="font-medium">Super Admin</dt>
              <dd className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Full administration, including role and privilege management.
              </dd>
            </div>
            <div className="py-2">
              <dt className="font-medium">Admin</dt>
              <dd className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Clinic operations, staff management and settings within existing permissions.
              </dd>
            </div>
            <div className="py-2">
              <dt className="font-medium">Staff</dt>
              <dd className="mt-0.5 text-[13px] leading-relaxed text-text-muted">
                Clinical work: Today, Patients, Calendar and their own Profile. No administration access.
              </dd>
            </div>
          </dl>
          <div className="mt-3 border-t border-border-subtle pt-3">
            <Button asChild variant="outline" size="sm">
              <Link to="/team">Open Team &amp; Access</Link>
            </Button>
            <span className="ml-3 text-xs text-text-muted">Staff accounts, roles and deactivation live there.</span>
          </div>
        </SettingsCard>

        <SettingsCard icon={HeartPulse} tint="teal" title="Clinical data & audit" description="Governance information exposed by the system today.">
          <p className="text-sm leading-relaxed text-text-muted">
            Clinical records carry a full amendment history inside each patient record. Audit
            events are stored by the backend and are not editable or deletable here. Backup and
            retention are operated at deployment level — DentalLife does not display backup
            timestamps or claim restore guarantees it cannot verify in this interface.
          </p>
        </SettingsCard>
      </div>

      <SettingsCard icon={Activity} tint="slate" title="System information" description="Reliably available application state. No credentials or internal identifiers are shown.">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <dl className="min-w-64 flex-1 divide-y divide-border-subtle">
            <InfoRow label="Application">DentalLife Clinic Management</InfoRow>
            <InfoRow label="Environment">{import.meta.env.MODE === "production" ? "Production" : "Development"}</InfoRow>
            <InfoRow label="Google Calendar integration">
              {statusQuery.isPending ? "Checking…" : connection?.connected ? "Connected" : "Not connected"}
            </InfoRow>
            <InfoRow label="This browser">{platform}</InfoRow>
          </dl>
          <Button type="button" variant="outline" size="sm" onClick={copyDiagnostics}>
            <Copy aria-hidden="true" /> Copy diagnostic summary
          </Button>
        </div>
        <p className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-text-muted">
          <Settings2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          The copied summary is sanitised: environment, platform and capability states only — no
          account details, tokens or clinical information.
        </p>
      </SettingsCard>
    </div>
  )
}
