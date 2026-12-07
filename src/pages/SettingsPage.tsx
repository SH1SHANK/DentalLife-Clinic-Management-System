import * as React from "react"
import { CalendarDays, CheckCircle2, ExternalLink, Link2Off } from "lucide-react"
import { useLocation, useNavigate } from "react-router"
import { toast } from "sonner"
import { useShellHeader } from "@/components/layout/ShellLayout"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { supabase } from "@/lib/supabase"

type CalendarConnection = {
  connected: boolean
  status: "not_connected" | "connected" | "expired"
  account_email: string | null
  last_synced_at: string | null
  error: string | null
}

const OAUTH_MESSAGES: Record<string, string> = {
  connected: "Google Calendar is connected.",
  denied: "Google Calendar access was declined.",
  invalid_state: "The connection request expired or was invalid. Please try again.",
  account_mismatch: "Connect using cloud.dentallife@gmail.com.",
  missing_refresh_token: "Google did not provide offline access. Try connecting again and approve the request.",
  failed: "Google Calendar could not be connected. Please try again.",
}

export function SettingsPage() {
  const [connection, setConnection] = React.useState<CalendarConnection | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [connecting, setConnecting] = React.useState(false)
  const [disconnecting, setDisconnecting] = React.useState(false)
  const [pageError, setPageError] = React.useState<string | null>(null)
  const location = useLocation()
  const navigate = useNavigate()

  const headerConfig = React.useMemo(() => ({ title: "Settings" }), [])
  useShellHeader(headerConfig)

  const loadStatus = React.useCallback(async () => {
    if (!supabase) {
      setPageError("Supabase is not configured.")
      setLoading(false)
      return
    }
    setLoading(true)
    const { data, error } = await supabase.functions.invoke("google-calendar-status")
    if (error) {
      setPageError("Could not load Google Calendar connection status.")
    } else {
      setConnection(data as CalendarConnection)
      setPageError(null)
    }
    setLoading(false)
  }, [])

  React.useEffect(() => {
    const timer = window.setTimeout(() => void loadStatus(), 0)
    return () => window.clearTimeout(timer)
  }, [loadStatus])

  React.useEffect(() => {
    const result = new URLSearchParams(location.search).get("google_calendar")
    if (!result) return
    const message = OAUTH_MESSAGES[result]
    if (result === "connected") toast.success(message)
    else toast.error(message ?? "Google Calendar connection failed.")
    navigate(location.pathname, { replace: true })
    window.setTimeout(() => void loadStatus(), 0)
  }, [location.pathname, location.search, loadStatus, navigate])

  const connect = async () => {
    if (!supabase || connecting) return
    setConnecting(true)
    const { data, error } = await supabase.functions.invoke("google-calendar-connect", { body: {} })
    if (error || !data?.authorization_url) {
      setPageError("Could not start Google Calendar authorization.")
      setConnecting(false)
      return
    }
    window.location.assign(data.authorization_url)
  }

  const disconnect = async () => {
    if (!supabase || disconnecting) return
    if (!window.confirm("Disconnect Google Calendar? Existing Google events will remain in Google Calendar.")) return
    setDisconnecting(true)
    const { error } = await supabase.functions.invoke("google-calendar-disconnect", { body: {} })
    if (error) {
      setPageError("Could not disconnect Google Calendar. Try again.")
    } else {
      toast.success("Google Calendar disconnected.")
      await loadStatus()
    }
    setDisconnecting(false)
  }

  const formatSyncTime = (value: string) => new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  }).format(new Date(value))

  return (
    <div className="mx-auto w-full max-w-3xl p-3 sm:p-5">
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <CalendarDays aria-hidden="true" className="size-5" />
            </span>
            <div>
              <CardTitle>Google Calendar</CardTitle>
              <CardDescription className="mt-1">Sync clinic appointments and send calendar invitations to patients.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {pageError && <Alert variant="destructive"><AlertDescription>{pageError}</AlertDescription></Alert>}
          {loading ? (
            <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground"><Spinner aria-hidden="true" />Loading connection status…</div>
          ) : connection?.connected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success"><CheckCircle2 aria-hidden="true" />Connected</Badge>
                <span className="text-sm font-medium">{connection.account_email}</span>
              </div>
              <dl className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Last successful sync</dt>
                  <dd className="mt-1 font-medium">{connection.last_synced_at ? formatSyncTime(connection.last_synced_at) : "No appointments synced yet"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Google account</dt>
                  <dd className="mt-1 font-medium">{connection.account_email}</dd>
                </div>
              </dl>
              {connection.error && <Alert variant="destructive"><AlertDescription>{connection.error}</AlertDescription></Alert>}
              <Button variant="outline" disabled={disconnecting} onClick={() => void disconnect()}>
                {disconnecting ? <Spinner aria-hidden="true" /> : <Link2Off aria-hidden="true" />}
                Disconnect
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {connection?.status === "expired" && <Alert variant="destructive"><AlertDescription>Google authorization expired or was revoked. Reconnect to resume synchronization.</AlertDescription></Alert>}
              <p className="text-sm text-muted-foreground">Connect the clinic calendar owned by cloud.dentallife@gmail.com. DentalLife remains the source of truth for appointments.</p>
              <Button disabled={connecting} onClick={() => void connect()}>
                {connecting ? <Spinner aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
                Connect Google Calendar
              </Button>
            </div>
          )}
          <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
            Appointment changes are synchronized in the background. Google sends event invitations when patient email addresses are available. Calendar reminder settings do not guarantee that every guest receives reminder emails at those exact times.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
