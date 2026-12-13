import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const treatmentsKeys = {
  all: (identity: QueryIdentity) => ["treatments", ...queryIdentityKey(identity)] as const,
  patient: (identity: QueryIdentity, patientId: string) =>
    [...treatmentsKeys.all(identity), "patient", patientId] as const,
  sessions: (identity: QueryIdentity, patientId: string) =>
    [...treatmentsKeys.all(identity), "sessions", patientId] as const,
}

export const treatmentsPolicy = {
  staleTime: 60_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const
