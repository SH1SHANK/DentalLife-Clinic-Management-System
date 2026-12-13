import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const visitsKeys = {
  all: (identity: QueryIdentity) => ["visits", ...queryIdentityKey(identity)] as const,
  patient: (identity: QueryIdentity, patientId: string) =>
    [...visitsKeys.all(identity), "patient", patientId] as const,
}

export const visitsPolicy = {
  staleTime: 60_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
