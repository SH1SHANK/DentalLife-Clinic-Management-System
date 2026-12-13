import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

/** Dashboard snapshot: operational data, short stale window (11.7 §6). */
export const dashboardKeys = {
  all: (identity: QueryIdentity) => ["dashboard", ...queryIdentityKey(identity)] as const,
  snapshot: (identity: QueryIdentity, includeAccessRequests: boolean) =>
    [...dashboardKeys.all(identity), "snapshot", includeAccessRequests] as const,
}

export const dashboardPolicy = {
  staleTime: 30_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
