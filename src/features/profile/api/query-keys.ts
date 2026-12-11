import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const profileKeys = {
  all: (identity: QueryIdentity) => ["profile", ...queryIdentityKey(identity)] as const,
  me: (identity: QueryIdentity) => [...profileKeys.all(identity), "me"] as const,
}

export const profilePolicy = {
  staleTime: 5 * 60_000,
  gcTime: 10 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
