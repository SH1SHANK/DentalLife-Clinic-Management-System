import * as React from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AuthProvider } from "@/features/auth"

/**
 * Test wrapper mirroring the app composition (Phase 11.7): components under
 * test may read auth identity and TanStack server state. Each render gets a
 * fresh in-memory QueryClient with retries disabled for deterministic tests.
 */
export function TestProviders({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      }),
  )
  return (
    <AuthProvider>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </AuthProvider>
  )
}
