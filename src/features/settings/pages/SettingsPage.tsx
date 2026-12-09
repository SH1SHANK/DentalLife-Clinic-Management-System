import * as React from "react"
import { CheckCircle2, ExternalLink, Link2Off } from "lucide-react"
import { useLocation, useNavigate } from "react-router"
import { toast } from "sonner"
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
      if (callbackResult === "connected") toast.success(message)
      else toast.error(message)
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

  const disconnect = async () => {
    const signal = lifetime.current?.signal
    if (!signal || signal.aborted || !isSupabaseConfigured || disconnecting) return
    if (
      !window.confirm(
        "Disconnect Google Calendar? Existing Google events will remain in Google Calendar.",
      )
    )
      return
    setDisconnecting(true)
    try {
      await disconnectGoogleCalendar()
      if (signal.aborted) return
      toast.success("Google Calendar disconnected.")
      await loadStatus()
    } catch {
      if (!signal.aborted) setPageError("Could not disconnect Google Calendar. Try again.")
    } finally {
      if (!signal.aborted) setDisconnecting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
      <p className="editorial-kicker mb-3">Settings · Integrations</p>
      <Card>
        <CardHeader>
          <div>
            <h2 className="editorial-heading">Google Calendar</h2>
            <CardDescription className="mt-1">
              Sync clinic appointments and send calendar invitations to
              patients.
            </CardDescription>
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
                  <dt className="editorial-kicker">Last successful sync</dt>
                  <dd className="mt-1 font-medium">
                    {connection.last_synced_at
                      ? formatSyncTime(connection.last_synced_at)
                      : "No appointments synced yet"}
                  </dd>
                </div>
                <div>
                  <dt className="editorial-kicker">Google account</dt>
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
                disabled={disconnecting}
                onClick={() => void disconnect()}
              >
                {disconnecting ? (
                  <Spinner aria-hidden="true" />
                ) : (
                  <Link2Off aria-hidden="true" />
                )}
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
              <Button disabled={connecting} onClick={() => void connect()}>
                {connecting ? (
                  <Spinner aria-hidden="true" />
                ) : (
                  <ExternalLink aria-hidden="true" />
                )}
                Connect Google Calendar
              </Button>
            </div>
          )}
          <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
            Appointment changes are synchronized in the background. Google sends
            event invitations when patient email addresses are available.
            Calendar reminder settings do not guarantee that every guest
            receives reminder emails at those exact times.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
