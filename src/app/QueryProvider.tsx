import * as React from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { useAuth } from "@/features/auth"
import { getAppQueryClient } from "@/shared/lib/query-client"
import { resetConnectivity } from "@/shared/lib/connectivity"

/**
 * Privacy fence (Phase 11.7 §5): whenever the authenticated identity
 * (user + clinic + role) changes — sign-out, account switch, session
 * invalidation, role change — cancel in-flight queries and clear the whole
 * in-memory cache. Late responses for cancelled/removed queries cannot
 * repopulate state. Keys also embed the identity as a second fence.
 */
function AuthCacheFence() {
  const { state } = useAuth()
  const client = getAppQueryClient()
  const identity =
    state.status === "ready"
      ? `${state.userId}:${state.access.clinicId}:${state.access.role}`
      : "signed-out"
  const previousRef = React.useRef(identity)

  React.useEffect(() => {
    if (previousRef.current === identity) return
    previousRef.current = identity
    void client.cancelQueries()
    client.clear()
    resetConnectivity()
  }, [identity, client])

  return null
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const client = getAppQueryClient()
  return (
    <QueryClientProvider client={client}>
      <AuthCacheFence />
      {children}
    </QueryClientProvider>
  )
}
