import * as React from "react"
import { CheckCircle2, ExternalLink, Link2Off } from "lucide-react"
import { useLocation, useNavigate } from "react-router"
import { notifyError, notifySuccess } from "@/shared/lib/toast"
import { useShellHeader } from "@/shared/ui/shell"
import { Alert, AlertDescription } from "@/shared/ui/primitives/alert"
import { Badge } from "@/shared/ui/primitives/badge"
import { Button } from "@/shared/ui/primitives/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/shared/ui/primitives/card"
import { Spinner } from "@/shared/ui/primitives/spinner"
import { ConfirmDialog } from "@/shared/ui/composites/confirm-dialog"
import {
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  startGoogleCalendarConnect,
  type GoogleCalendarConnection,
} from "../api/settings.ts"
import { formatKolkataDateTime as formatSyncTime } from "@/shared/lib/date"
import { isSupabaseConfigured } from "@/shared/config/env"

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
  const [connection, setConnection] = React.useState<GoogleCalendarConnection | null>(
    null,
  )
  const [loading, setLoading] = React.useState(true)
  const [connecting, setConnecting] = React.useState(false)
  const [disconnecting, setDisconnecting] = React.useState(false)
  const [pageError, setPageError] = React.useState<string | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const lifetime = React.useRef<AbortController>(null)
  const statusRequest = React.useRef(0)
  const callbackHandled = React.useRef<string>(null)

  const headerConfig = React.useMemo(() => ({ title: "Settings" }), [])
  useShellHeader(headerConfig)

  const loadStatus = React.useCallback(async () => {
    if (!isSupabaseConfigured) {
      setPageError("Supabase is not configured.")
      setLoading(false)
      return
    }
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted) return
    const id = ++statusRequest.current
    setLoading(true)
    try {
      const status = await getGoogleCalendarStatus()
      if (signal.aborted || id !== statusRequest.current) return
      setConnection(status)
      setPageError(null)
    } catch {
      if (!signal.aborted && id === statusRequest.current) {
        setPageError("Could not load Google Calendar connection status.")
      }
    } finally {
      if (!signal.aborted && id === statusRequest.current) setLoading(false)
    }
  }, [])

  const callbackResult = new URLSearchParams(location.search).get("google_calendar")
  React.useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])

  React.useEffect(() => {
    if (callbackResult) {
      if (callbackHandled.current === location.key) return
      callbackHandled.current = location.key
      const message = Object.hasOwn(OAUTH_MESSAGES, callbackResult)
        ? OAUTH_MESSAGES[callbackResult]
        : "Google Calendar connection failed."
      if (callbackResult === "connected") notifySuccess(message)
      else notifyError(message)
      void navigate("/settings", { replace: true })
      return
    }
    const timer = window.setTimeout(() => void loadStatus(), 0)
    return () => window.clearTimeout(timer)
  }, [callbackResult, location.key, loadStatus, navigate])

  const connect = async () => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || !isSupabaseConfigured || connecting) return
    setConnecting(true)
    try {
      const authUrl = await startGoogleCalendarConnect()
      if (!signal.aborted) window.location.assign(authUrl)
    } catch {
      if (signal.aborted) return
      setPageError("Could not start Google Calendar authorization.")
      setConnecting(false)
    }
  }

  const [disconnectOpen, setDisconnectOpen] = React.useState(false)

  const disconnect = async () => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || !isSupabaseConfigured || disconnecting) return
    setDisconnectOpen(false)
    setDisconnecting(true)
    try {
      await disconnectGoogleCalendar()
      if (signal.aborted) return
      notifySuccess("Google Calendar disconnected.")
      await loadStatus()
    } catch {
      if (!signal.aborted) setPageError("Could not disconnect Google Calendar. Try again.")
    } finally {
      if (!signal.aborted) setDisconnecting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
      <h1 className="mb-4 font-heading text-xl font-semibold tracking-[-0.01em]">
        Integrations
      </h1>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="editorial-heading">Google Calendar</h2>
              <CardDescription className="mt-1">
                Sync clinic appointments and send calendar invitations to
                patients.
              </CardDescription>
            </div>
            {!loading &&
              (connection?.connected ? (
                <Badge variant="success">
                  <CheckCircle2 aria-hidden="true" />
                  Connected
                </Badge>
              ) : connection?.status === "expired" ? (
                <Badge variant="destructive">Authorization expired</Badge>
              ) : (
                <Badge variant="secondary">Not connected</Badge>
              ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {pageError && (
            <Alert variant="destructive">
              <AlertDescription>{pageError}</AlertDescription>
            </Alert>
          )}
          {loading ? (
            <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              Loading connection status…
            </div>
          ) : connection?.connected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">
                  <CheckCircle2 aria-hidden="true" />
                  Connected
                </Badge>
                <span className="text-sm font-medium">
                  {connection.account_email}
                </span>
              </div>
              <dl className="grid gap-3 border-y border-border py-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Last successful sync</dt>
                  <dd className="mt-1 font-medium">
                    {connection.last_synced_at
                      ? formatSyncTime(connection.last_synced_at)
                      : "No appointments synced yet"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">Google account</dt>
                  <dd className="mt-1 font-medium">
                    {connection.account_email}
                  </dd>
                </div>
              </dl>
              {connection.error && (
                <Alert variant="destructive">
                  <AlertDescription>{connection.error}</AlertDescription>
                </Alert>
              )}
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
              {connection?.status === "expired" && (
                <Alert variant="destructive">
                  <AlertDescription>
                    Google authorization expired or was revoked. Reconnect to
                    resume synchronization.
                  </AlertDescription>
                </Alert>
              )}
              <p className="text-sm text-muted-foreground">
                Connect the clinic calendar owned by cloud.dentallife@gmail.com.
                DentalLife remains the source of truth for appointments.
              </p>
              <Button loading={connecting} className="w-full sm:w-auto" onClick={() => void connect()}>
                {!connecting && <ExternalLink aria-hidden="true" />}
                {connection?.status === "expired"
                  ? "Reconnect Google Calendar"
                  : "Connect Google Calendar"}
              </Button>
            </div>
          )}
          <div className="border-t border-border pt-3">
            <h3 className="text-sm font-semibold">How sync works</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>
                Appointment changes are synchronized in the background, usually
                within a minute.
              </li>
              <li>
                Google sends event invitations when patient email addresses
                are available.
              </li>
              <li>
                Calendar reminder settings do not guarantee that every guest
                receives reminder emails at those exact times.
              </li>
            </ul>
          </div>
        </CardContent>
      </Card>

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
