import { queryIdentityKey, type QueryIdentity } from "../../../shared/lib/query-identity.ts"

export const patientsKeys = {
  all: (identity: QueryIdentity) => ["patients", ...queryIdentityKey(identity)] as const,
  list: (identity: QueryIdentity, query: string, limit: number) =>
    [...patientsKeys.all(identity), "list", query, limit] as const,
  record: (identity: QueryIdentity, patientId: string) =>
    [...patientsKeys.all(identity), "record", patientId] as const,
  search: (identity: QueryIdentity, query: string, limit: number) =>
    [...patientsKeys.all(identity), "search", query, limit] as const,
}

export const patientsListPolicy = {
  staleTime: 60_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  refetchOnReconnect: true,
} as const

export const patientRecordPolicy = {
  staleTime: 60_000,
  gcTime: 5 * 60_000,
  refetchOnWindowFocus: false,
  // A mounted record refetches on reconnect so edits reconcile against the
  // authoritative revision before the next save; form state is never touched
  // by the query layer.
  refetchOnReconnect: true,
} as const
