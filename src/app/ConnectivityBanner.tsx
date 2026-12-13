import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react"
import { useConnectivityState } from "@/shared/lib/connectivity"

/**
 * Contextual connectivity feedback (Phase 11.7 §13): one calm inline banner
 * for persistent states only — transient per-request failures surface in
 * their own feature UI with retry, never as repeated toasts.
 */
export function ConnectivityBanner() {
  const connectivity = useConnectivityState()

  if (connectivity === "online") return null

  const content =
    connectivity === "offline"
      ? {
          icon: <CloudOff aria-hidden="true" className="size-4 shrink-0" />,
          text: "You are offline. Saved work is unaffected; changes you make will not save until you reconnect.",
        }
      : connectivity === "reconnecting"
        ? {
            icon: <RefreshCw aria-hidden="true" className="size-4 shrink-0 animate-spin" />,
            text: "Reconnecting…",
          }
        : connectivity === "auth-expired"
          ? {
              icon: <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />,
              text: "Your session has expired. Sign in again to continue.",
            }
          : connectivity === "backend-unavailable"
            ? {
                icon: <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />,
                text: "The clinic server is unavailable. Showing the last data we loaded — check the connection and try again.",
              }
            : {
                icon: <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />,
                text: "Connection is having trouble. Showing the last data we loaded.",
              }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 border-b border-border bg-muted/60 px-4 py-2 text-xs text-muted-foreground"
    >
      {content.icon}
      <span>{content.text}</span>
    </div>
  )
}
