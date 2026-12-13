import * as React from "react"
import { CheckCircle2, ExternalLink, Link2Off } from "lucide-react"
import { useLocation, useNavigate } from "react-router"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import { SettingsSection } from "@/shared/ui/composites"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { ConfirmDialog } from "@/shared/ui/composites/confirm-dialog"
import {
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  startGoogleCalendarConnect,
} from "../api/settings.ts"
import { settingsKeys, settingsPolicy } from "../api/query-keys.ts"
import { isSupabaseConfigured } from "@/shared/config/env"
import { useAuth } from "@/features/auth"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ANONYMOUS_IDENTITY } from "@/shared/lib/query-identity"
import { trackCriticalOperation } from "@/shared/lib/critical-operations"

const OAUTH_MESSAGES: Record<string, string> = {
  connected: "Google Calendar is connected.",
  denied: "Google Calendar access was declined.",
  invalid_state:
    "The connection request expired or was invalid. Please try again.",
  account_mismatch: "Connect using cloud.dentallife@gmail.com.",
  missing_refresh_token:
    "Google did not provide offline access. Try connecting again and approve the request.",
  failed: "Google Calendar could not be connected. Please try again.",
}

export function SettingsPage() {
  const [connecting, setConnecting] = React.useState(false)
  const [disconnecting, setDisconnecting] = React.useState(false)
  const [pageError, setPageError] = React.useState<string | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { state: authState, userId } = useAuth()
  const queryClient = useQueryClient()
  const identity = React.useMemo(
    () =>
      authState.status === "ready"
        ? { userId: authState.userId, role: authState.access.role }
        : ANONYMOUS_IDENTITY,
    [authState],
  )
  const callbackHandled = React.useRef<string>(null)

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
  const loadStatus = React.useCallback(async () => {
    await statusQuery.refetch()
  }, [statusQuery])

  const callbackResult = new URLSearchParams(location.search).get("google_calendar")
  React.useEffect(() => {
    if (!callbackResult) return
    if (callbackHandled.current === location.key) return
    callbackHandled.current = location.key
    const message = Object.hasOwn(OAUTH_MESSAGES, callbackResult)
      ? OAUTH_MESSAGES[callbackResult]
      : "Google Calendar connection failed."
    if (callbackResult === "connected") {
      notifySuccess(message)
      void queryClient.invalidateQueries({ queryKey: settingsKeys.all(identity) })
    } else notifyError(message)
    void navigate("/settings", { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callbackResult, location.key, navigate])

  const connect = async () => {
    if (!isSupabaseConfigured || connecting) return
    setConnecting(true)
    try {
      const authUrl = await trackCriticalOperation("admin-operation", () =>
        startGoogleCalendarConnect(),
      )
      window.location.assign(authUrl)
    } catch {
      setPageError("Could not start Google Calendar authorization.")
      setConnecting(false)
    }
  }

  const [disconnectOpen, setDisconnectOpen] = React.useState(false)

  const disconnect = async () => {
    if (!isSupabaseConfigured || disconnecting) return
    setDisconnectOpen(false)
    setDisconnecting(true)
    try {
      await trackCriticalOperation("admin-operation", () => disconnectGoogleCalendar())
      notifySuccess("Google Calendar disconnected.")
      await loadStatus()
    } catch {
      setPageError("Could not disconnect Google Calendar. Try again.")
    } finally {
      setDisconnecting(false)
    }
  }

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
        {(pageError ?? (statusQuery.isError && !statusQuery.data
          ? "Could not load Google Calendar connection status."
          : null)) && (
          <Alert variant="destructive">
            <AlertDescription>{pageError ?? "Could not load Google Calendar connection status."}</AlertDescription>
          </Alert>
        )}
        {loading ? (
          <div className="flex items-center gap-2 py-3 text-sm text-gray-500">
            <Spinner aria-hidden="true" />
            Loading connection status…
          </div>
        ) : connection?.connected ? (
          <div className="space-y-4">
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              loading={disconnecting}
              onClick={() => setDisconnectOpen(true)}
              >
                {!disconnecting && <Link2Off aria-hidden="true" />}
                Disconnect
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Connect the clinic's Google Calendar to send appointment
                invitations. DentalLife remains the source of truth for
                appointments.
              </p>
              <Button loading={connecting} className="w-full sm:w-auto" onClick={() => void connect()}>
                {!connecting && <ExternalLink aria-hidden="true" />}
                Connect Google Calendar
              </Button>
            </div>
          )}
          <div className="border-t border-gray-200 pt-4">
            <h3 className="text-sm font-semibold text-gray-900">Appointment invitations</h3>
            <p className="mt-2 text-sm text-muted-foreground">After an appointment is saved, Google can notify the patient by email. If a request fails, open the appointment to retry. Google acceptance does not confirm email delivery.</p>
          </div>
      </SettingsSection>

      <ConfirmDialog
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        title="Disconnect Google Calendar?"
        description="Existing Google events will remain in Google Calendar. DentalLife appointments are unaffected."
        cancelLabel="Keep connected"
        confirmLabel="Disconnect"
        tone="danger"
        onConfirm={() => void disconnect()}
      />
    </div>
  )
}
