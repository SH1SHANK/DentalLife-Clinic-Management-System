import * as React from "react"
import {
  CheckCircle2,
  Copy,
  Globe,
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
import { SettingsCard, SettingsDisclosure, SettingsGroup, SettingsRow } from "./SettingsRow"

function ValueRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <SettingsRow title={label}>
      <span className="text-sm font-medium tabular-nums">{children}</span>
    </SettingsRow>
  )
}

/**
 * Clinic administration (Profile V4): concise operational groups. Values
 * shown are the deployment's actual fixed configuration — nothing here is
 * editable in the browser, and nothing is simulated.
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
      <p className="flex items-start gap-2 text-[13px] leading-relaxed text-text-muted">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-hover" />
        <span>
          Clinic-wide configuration — changes here apply to everyone at DentalLife. You are signed
          in as <strong className="text-text">{formatRoleLabel(role)}</strong>; sensitive operations
          remain enforced by the backend.
        </span>
      </p>

      <SettingsGroup title="Clinic information">
        <ValueRow label="Clinic display name">DentalLife</ValueRow>
        <ValueRow label="Deployment">Single clinic</ValueRow>
        <ValueRow label="Scheduling timezone">{CLINIC_TIMEZONE}</ValueRow>
        <p className="py-2 text-[13px] leading-relaxed text-text-muted">
          Clinic identity and timezone are deployment configuration. Appointments are stored in UTC
          and always displayed in clinic time.
        </p>
      </SettingsGroup>

      <SettingsGroup title="Scheduling configuration">
        <ValueRow label="Opening time">{formatMinutes12h(OPD_START_HOUR * 60)}</ValueRow>
        <ValueRow label="Closing time">{formatMinutes12h(OPD_END_HOUR * 60)}</ValueRow>
        <ValueRow label="Scheduling interval">{SLOT_GRANULARITY_MINUTES} minutes</ValueRow>
        <ValueRow label="Out-of-hours appointments">Allowed (not restricted)</ValueRow>
        <p className="py-2 text-[13px] leading-relaxed text-text-muted">
          Current defaults used by Calendar and booking. Existing appointments are never rewritten
          when defaults change.
        </p>
      </SettingsGroup>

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
          administrative events are recorded by the backend. Audit records are read-only and are
          never edited or deleted from this interface.
        </p>
        <SettingsDisclosure title="Backup & retention" description="How recovery is operated.">
          <p className="text-sm leading-relaxed text-text-muted">
            Backup and retention are operated at deployment level. DentalLife does not display
            backup timestamps or claim restore guarantees it cannot verify here — ask your clinic
            administrator or hosting provider for the current backup status.
          </p>
        </SettingsDisclosure>
      </SettingsGroup>

      <section aria-label="System details" className="rounded-xl border border-border bg-surface">
        <SettingsDisclosure title="System details" description="Sanitised application state — no credentials or account identifiers.">
          <dl className="divide-y divide-border-subtle">
            <ValueRow label="Application">DentalLife Clinic Management</ValueRow>
            <ValueRow label="Environment">
              {import.meta.env.MODE === "production" ? "Production" : "Development"}
            </ValueRow>
            <ValueRow label="Google Calendar integration">
              {statusQuery.isPending ? "Checking…" : connection?.connected ? "Connected" : "Not connected"}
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
          </div>
        </SettingsDisclosure>
      </section>
    </div>
  )
}
