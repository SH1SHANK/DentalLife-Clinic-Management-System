import * as React from "react"
import { CheckCircle2 } from "lucide-react"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { SettingsSection } from "@/shared/ui/composites"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { getGoogleCalendarStatus } from "../api/settings.ts"
import { settingsKeys, settingsPolicy } from "../api/query-keys.ts"
import { isSupabaseConfigured } from "@/shared/config/env"
import { useAuth } from "@/features/auth"
import { useQuery } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"

export function SettingsPage() {
  const { state: authState, userId } = useAuth()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )

  const headerConfig = React.useMemo(() => ({ title: "Settings" }), [])
  useShellHeader(headerConfig)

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
  const loading = statusQuery.isPending

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <SettingsSection
        id="google-calendar"
        title="Google Calendar"
        description="Send calendar invitations to patients."
        badge={
          !loading ? (
            connection?.connected ? (
              <Badge variant="success">
                <CheckCircle2 aria-hidden="true" />
                Connected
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
        {loading ? (
          <div className="flex items-center gap-2 py-3 text-sm text-text-muted">
            <Spinner aria-hidden="true" />
            Loading connection status…
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {connection?.connected
              ? "The clinic calendar is connected. Appointment invitations are sent from it when appointments are saved. DentalLife remains the source of truth for appointments."
              : "Appointment invitations are not configured. DentalLife remains the source of truth for appointments."}
          </p>
        )}
        <div className="border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-text">Appointment invitations</h3>
          <p className="mt-2 text-sm text-muted-foreground">After an appointment is saved, Google can notify the patient by email. If a request fails, open the appointment to retry. Google acceptance does not confirm email delivery.</p>
        </div>
      </SettingsSection>
    </div>
  )
}
