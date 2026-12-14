import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const settingsKeys = {
  all: (identity: QueryIdentity) => ["settings", ...queryIdentityKey(identity)] as const,
  googleCalendar: (identity: QueryIdentity, userId: string) =>
    [...settingsKeys.all(identity), "google-calendar", userId] as const,
  clinic: (identity: QueryIdentity) =>
    [...settingsKeys.all(identity), "clinic"] as const,
}

export const settingsPolicy = {
  staleTime: 5 * 60_000,
  gcTime: 10 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
