import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const teamKeys = {
  all: (identity: QueryIdentity) => ["team", ...queryIdentityKey(identity)] as const,
  directory: (identity: QueryIdentity) =>
    [...teamKeys.all(identity), "directory"] as const,
  invitations: (identity: QueryIdentity) =>
    [...teamKeys.all(identity), "invitations"] as const,
  activity: (identity: QueryIdentity) =>
    [...teamKeys.all(identity), "activity"] as const,
}

export const teamPolicy = {
  staleTime: 30_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
