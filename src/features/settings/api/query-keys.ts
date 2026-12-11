import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const settingsKeys = {
  all: (identity: QueryIdentity) => ["settings", ...queryIdentityKey(identity)] as const,
  googleCalendar: (identity: QueryIdentity, userId: string) =>
    [...settingsKeys.all(identity), "google-calendar", userId] as const,
}

export const diagnosticsKeys = {
  all: (identity: QueryIdentity) => ["diagnostics", ...queryIdentityKey(identity)] as const,
  operational: (identity: QueryIdentity) =>
    [...diagnosticsKeys.all(identity), "operational"] as const,
}

export const diagnosticsPolicy = {
  staleTime: 60_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const

export const settingsPolicy = {
  staleTime: 5 * 60_000,
  gcTime: 10 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
